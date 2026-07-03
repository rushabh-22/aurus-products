from urllib.parse import parse_qs

from channels.db import database_sync_to_async
@database_sync_to_async
def get_user_for_token(token):
    try:
        from rest_framework_simplejwt.authentication import JWTAuthentication
        auth = JWTAuthentication()
        validated = auth.get_validated_token(token)
        return auth.get_user(validated)
    except Exception:
        return None


class JwtAuthMiddleware:
    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        query_string = scope.get('query_string', b'').decode()
        params = parse_qs(query_string)
        token = params.get('token', [None])[0]
        from django.contrib.auth.models import AnonymousUser
        user = await get_user_for_token(token) if token else None
        scope['user'] = user or AnonymousUser()
        return await self.inner(scope, receive, send)
