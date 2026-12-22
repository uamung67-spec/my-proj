from pathlib import PurePath

from django.contrib.admin.views.decorators import staff_member_required
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_safe

from .models import CareArticle


@never_cache
@staff_member_required(login_url="login")
@require_safe
def care_image(request, pk):
    article = get_object_or_404(CareArticle, pk=pk)
    types = {".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
    mime = types.get(PurePath(article.image.name).suffix) if article.image else None
    if not mime:
        raise Http404
    try:
        stream = article.image.open("rb")
    except FileNotFoundError as error:
        raise Http404 from error
    return FileResponse(stream, content_type=mime)
