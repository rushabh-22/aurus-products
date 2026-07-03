from accounts.context_service import resolve_request_context


class CurrentPlatformContextMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.current_context = None
        if getattr(request, "user", None) and request.user.is_authenticated:
            query_params = getattr(request, "query_params", request.GET)
            request.current_context = resolve_request_context(
                request.user,
                workspace_id=request.headers.get("X-Workspace-Id") or query_params.get("workspace_id"),
                product_slug=request.headers.get("X-Product-Slug")
                or query_params.get("product")
                or query_params.get("product_slug"),
                access_mode=request.headers.get("X-Access-Mode") or query_params.get("access_mode"),
                role_name=request.headers.get("X-Role-Name")
                or query_params.get("role")
                or query_params.get("role_name"),
            )
        return self.get_response(request)
