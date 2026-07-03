#!/usr/bin/env python3
"""
Database Table Creation Script for AI Agent Demo
================================================

This script creates all necessary database tables for the AI agent system
and populates them with sample loan application data for immediate demo use.

Run this once to set up your production PostgreSQL database.
"""

import os
import sys
from pathlib import Path

# Add app directory to path for imports
sys.path.insert(0, str(Path(__file__).parent / "app"))

from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
import logging

# Set up logging
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

def load_environment():
    """Load environment variables from .env file if available"""
    env_file = Path(__file__).parent / ".env"
    if env_file.exists():
        with open(env_file) as f:
            for line in f:
                if line.strip() and not line.startswith('#'):
                    key, value = line.strip().split('=', 1)
                    os.environ[key] = value

def create_database_tables():
    """Create all database tables using SQLAlchemy models"""
    logger.info("🗄️ Creating database tables...")
    
    try:
        # Import models to ensure they're registered with SQLAlchemy
        from app.models.database import Base, engine
        from app.models.loan_models import LoanApplication, Identity, UploadedFile
        from app.models.document_models import DocumentType, User
        
        # Create all tables
        Base.metadata.create_all(bind=engine)
        logger.info("✅ All database tables created successfully!")
        return engine
        
    except Exception as e:
        logger.error(f"❌ Failed to create tables: {str(e)}")
        return None

def create_sample_data(engine):
    """Create sample loan application data for demo"""
    logger.info("📋 Creating sample loan application data...")
    
    try:
        from sqlalchemy.orm import sessionmaker
        from app.models.loan_models import LoanApplication, Identity, UploadedFile
        from app.models.document_models import DocumentType, User
        from datetime import datetime
        
        Session = sessionmaker(bind=engine)
        session = Session()
        
        # Create document types if they don't exist
        doc_types = ['w2', 'paystub', 'bank_statement', 'tax_return', 'employment_letter']
        for doc_type_name in doc_types:
            existing = session.query(DocumentType).filter(DocumentType.name == doc_type_name).first()
            if not existing:
                doc_type = DocumentType(
                    name=doc_type_name,
                    description=f"{doc_type_name.replace('_', ' ').title()} document"
                )
                session.add(doc_type)
        
        session.commit()
        
        # Create sample user if doesn't exist
        sample_user = session.query(User).filter(User.email == "demo@dokrunch.com").first()
        if not sample_user:
            sample_user = User(
                email="demo@dokrunch.com",
                firebase_uid="demo_user_12345",
                role="loan_officer"
            )
            session.add(sample_user)
            session.commit()
        
        # Create sample loan application
        existing_loan = session.query(LoanApplication).filter(LoanApplication.loan_id == "DEMO_LOAN_001").first()
        if not existing_loan:
            sample_loan = LoanApplication(
                loan_id="DEMO_LOAN_001",
                borrower_name="John Doe",
                borrower_email="john.doe@example.com",
                loan_amount=250000.00,
                loan_type="conventional",
                status="under_review",
                created_by_id=sample_user.id,
                created_at=datetime.utcnow()
            )
            session.add(sample_loan)
            session.commit()
            
            # Create sample identities
            identities = [
                Identity(
                    loan_application_id=sample_loan.id,
                    full_name="John Doe",
                    confidence_score=0.95,
                    source_document="loan_application"
                ),
                Identity(
                    loan_application_id=sample_loan.id,
                    full_name="John A. Doe",
                    confidence_score=0.92,
                    source_document="w2_document"
                ),
                Identity(
                    loan_application_id=sample_loan.id,
                    full_name="J. Doe",
                    confidence_score=0.88,
                    source_document="bank_statement"
                )
            ]
            
            for identity in identities:
                session.add(identity)
            
            # Create sample uploaded files
            doc_types_obj = session.query(DocumentType).all()
            doc_type_map = {dt.name: dt for dt in doc_types_obj}
            
            sample_files = [
                UploadedFile(
                    loan_application_id=sample_loan.id,
                    name="john_doe_w2_2024.pdf",
                    document_type_id=doc_type_map['w2'].id if 'w2' in doc_type_map else None,
                    file_size=156780,
                    status="processed",
                    uploaded_by_id=sample_user.id
                ),
                UploadedFile(
                    loan_application_id=sample_loan.id,
                    name="john_doe_paystub_oct2024.pdf",
                    document_type_id=doc_type_map['paystub'].id if 'paystub' in doc_type_map else None,
                    file_size=89432,
                    status="processed",
                    uploaded_by_id=sample_user.id
                ),
                UploadedFile(
                    loan_application_id=sample_loan.id,
                    name="john_doe_bank_statement.pdf",
                    document_type_id=doc_type_map['bank_statement'].id if 'bank_statement' in doc_type_map else None,
                    file_size=234567,
                    status="processed",
                    uploaded_by_id=sample_user.id
                )
            ]
            
            for file in sample_files:
                session.add(file)
            
            session.commit()
            logger.info("✅ Sample loan application data created successfully!")
            logger.info(f"   📊 Loan ID: {sample_loan.loan_id}")
            logger.info(f"   👤 Borrower: {sample_loan.borrower_name}")
            logger.info(f"   📄 Documents: {len(sample_files)} files")
            logger.info(f"   🆔 Identities: {len(identities)} variations")
            
        else:
            logger.info("✅ Sample data already exists - skipping creation")
        
        session.close()
        return True
        
    except Exception as e:
        logger.error(f"❌ Failed to create sample data: {str(e)}")
        return False

def test_database_connection():
    """Test that we can connect to the database"""
    logger.info("🔍 Testing database connection...")
    
    try:
        database_url = os.getenv('DATABASE_URL')
        if not database_url:
            logger.error("❌ DATABASE_URL not found in environment")
            return False
        
        engine = create_engine(database_url)
        with engine.connect() as connection:
            result = connection.execute(text("SELECT 1"))
            logger.info("✅ Database connection successful!")
            return True
            
    except Exception as e:
        logger.error(f"❌ Database connection failed: {str(e)}")
        return False

def main():
    """Main function to set up database for demo"""
    logger.info("🚀 Setting up AI Agent Database for Demo")
    logger.info("=" * 50)
    
    # Load environment variables
    load_environment()
    
    # Test database connection
    if not test_database_connection():
        logger.error("💥 Cannot proceed without database connection")
        return False
    
    # Create tables
    engine = create_database_tables()
    if not engine:
        logger.error("💥 Cannot proceed without database tables")
        return False
    
    # Create sample data
    if not create_sample_data(engine):
        logger.error("💥 Failed to create sample data")
        return False
    
    logger.info("")
    logger.info("🎉 DATABASE SETUP COMPLETE!")
    logger.info("=" * 50)
    logger.info("✅ Tables created")
    logger.info("✅ Sample loan application ready")
    logger.info("✅ AI agents can now process real data")
    logger.info("")
    logger.info("🚀 Ready for AI agent demo!")
    
    return True

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)
