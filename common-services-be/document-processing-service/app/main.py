from fastapi import FastAPI, Depends, HTTPException, Security, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from fastapi.responses import JSONResponse
import logging
import os
import time
from contextlib import asynccontextmanager

from app.core.config import settings
from app.core.database import engine, Base
from app.api.endpoints import documents
from app.services.document_extraction_azure import azure_client

# Configure logging
if settings.ENVIRONMENT == "production":
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
    )
else:
    logging.basicConfig(level=logging.DEBUG)
logger = logging.getLogger(__name__)

# Create database tables
Base.metadata.create_all(bind=engine)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    port = os.environ.get("PORT", "unknown")
    logger.info(f"FastAPI starting on port: {port}")
    logger.info(f"Environment PORT variable: {port}")
    logger.info("Azure Document Intelligence configured: %s", azure_client.is_configured)
    yield
    # Shutdown (if needed)
    logger.info("FastAPI shutting down")

# Initialize FastAPI
app = FastAPI(
    lifespan=lifespan,
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    docs_url=f"{settings.API_V1_STR}/docs",
    redoc_url=f"{settings.API_V1_STR}/redoc",
)

# Security
security = HTTPBearer(auto_error=False)

async def verify_api_key(credentials: HTTPAuthorizationCredentials = Security(security)):
    """Verify API key if configured"""
    if settings.API_KEY:
        if not credentials or credentials.credentials != settings.API_KEY:
            raise HTTPException(status_code=401, detail="Invalid API key")
    return credentials

# MINIMAL CORS setup to avoid crashes
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "HEAD", "PATCH"],
    allow_headers=["*"],
)

# Include routers (temporarily disable auth for debugging)
app.include_router(
    documents.router,
    prefix=f"{settings.API_V1_STR}/documents",
    tags=["documents"],
    dependencies=[Depends(verify_api_key)] if settings.API_KEY else []
)

@app.get("/")
async def root():
    return {
        "message": "Document Processing Service", 
        "version": "1.0.0",
        "docs": f"{settings.API_V1_STR}/docs"
    }

@app.get("/health")
async def health_check():
    """
    Health check endpoint for monitoring service availability.
    """
    try:
        # You can add more comprehensive health checks here
        # Check database connection, Azure service availability, etc.
        return {
            "status": "healthy",
            "timestamp": time.time(),
            "dependencies": {
                "azure_document_intelligence": "configured" if settings.azure_configured else "missing_config",
                "backend_callback_url": "configured" if settings.DOKRUNCH_BACKEND_URL else "missing_config",
                "api_key": "configured" if settings.API_KEY else "disabled",
            },
        }
    except Exception as e:
        logger.error(f"Health check failed: {e}")
        raise HTTPException(status_code=503, detail="Service unavailable")

# Simple OPTIONS handler
@app.options("/{full_path:path}")
async def options_handler():
    return {"message": "OK"}

import socket
import asyncio
import httpx

@app.get("/debug-django-connection")
async def debug_django_connection():
    """Debug connection to Django step by step"""
    
    results = {
        "fastapi_info": {
            "port": os.environ.get("PORT"),
            "dokrunch_backend_url": settings.DOKRUNCH_BACKEND_URL
        },
        "tests": []
    }
    
    # Parse Django URL
    from urllib.parse import urlparse
    parsed_url = urlparse(settings.DOKRUNCH_BACKEND_URL)
    django_host = parsed_url.hostname
    django_port = parsed_url.port or (443 if parsed_url.scheme == 'https' else 80)
    
    # Test 1: DNS Resolution
    try:
        django_ip = socket.gethostbyname(django_host)
        results["tests"].append({
            "test": "dns_resolution",
            "success": True,
            "host": django_host,
            "resolved_ip": django_ip
        })
    except Exception as e:
        results["tests"].append({
            "test": "dns_resolution", 
            "success": False,
            "host": django_host,
            "error": str(e)
        })
    
    # Test 2: TCP Connection
    try:
        reader, writer = await asyncio.wait_for(
            asyncio.open_connection(django_host, django_port),
            timeout=10.0
        )
        writer.close()
        await writer.wait_closed()
        results["tests"].append({
            "test": "tcp_connection",
            "success": True,
            "host": django_host,
            "port": django_port
        })
    except Exception as e:
        results["tests"].append({
            "test": "tcp_connection",
            "success": False,
            "host": django_host, 
            "port": django_port,
            "error": str(e)
        })
    
    # Test 3: HTTP Request
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.get(f"{settings.DOKRUNCH_BACKEND_URL}/health/")
            results["tests"].append({
                "test": "http_request",
                "success": True,
                "status_code": response.status_code,
                "response_size": len(response.content)
            })
    except Exception as e:
        results["tests"].append({
            "test": "http_request",
            "success": False,
            "error": str(e),
            "error_type": type(e).__name__
        })
    
    return results

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Global exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error"}
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host="0.0.0.0",
        port=8001,
        reload=True
    )
