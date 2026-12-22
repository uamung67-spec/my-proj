from django.contrib.admin.models import ADDITION, CHANGE, LogEntry
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.contrib.auth.forms import AuthenticationForm, UserCreationForm
from django.contrib.auth.views import LoginView
from django.contrib.contenttypes.models import ContentType
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.shortcuts import get_object_or_404, redirect, render
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_http_methods, require_POST, require_safe

User = get_user_model()


def can_enter_panel(user):
    return user.is_active and user.is_staff


class PanelAuthenticationForm(AuthenticationForm):
    def confirm_login_allowed(self, user):
        super().confirm_login_allowed(user)
        if not can_enter_panel(user):
            raise ValidationError(self.error_messages["invalid_login"], code="invalid_login")


class PanelLogin(LoginView):
    authentication_form = PanelAuthenticationForm
    template_name = "panel/login.html"


def require_owner(user):
    if not (can_enter_panel(user) and user.is_superuser):
        raise PermissionDenied


def operator_accounts():
    return User.objects.filter(is_staff=True, is_superuser=False)


def log_access_change(actor, operator, flag, message):
    LogEntry.objects.create(
        user=actor,
        content_type=ContentType.objects.get_for_model(User),
        object_id=str(operator.pk),
        object_repr=operator.get_username(),
        action_flag=flag,
        change_message=message,
    )


@never_cache
@login_required
@require_safe
def dashboard(request):
    if not can_enter_panel(request.user):
        raise PermissionDenied
    from tooba.fulfillment.models import InstallmentReminder

    overdue_count = InstallmentReminder.objects.filter(
        kind=InstallmentReminder.Kind.OVERDUE, acknowledged_at=None,
    ).count()
    return render(request, "panel/dashboard.html", {"overdue_count": overdue_count})


@never_cache
@login_required
@require_http_methods(["GET", "HEAD", "POST"])
def operators(request):
    require_owner(request.user)
    form = UserCreationForm(request.POST if request.method == "POST" else None)
    if request.method == "POST" and form.is_valid():
        operator = form.save(commit=False)
        operator.is_staff = True
        try:
            with transaction.atomic():
                operator.save()
                log_access_change(request.user, operator, ADDITION, "ایجاد ادمین سفارش")
        except IntegrityError:
            if not User.objects.filter(username=operator.username).exists():
                raise
            form.add_error("username", "این نام کاربری قبلاً ثبت شده است.")
        else:
            return redirect("operators")
    return render(request, "panel/operators.html", {
        "form": form,
        "operators": operator_accounts().order_by("username"),
    })


@login_required
@require_POST
@transaction.atomic
def revoke_operator(request, pk):
    require_owner(request.user)
    operator = get_object_or_404(operator_accounts().select_for_update(), pk=pk)
    if operator.is_active:
        operator.is_active = False
        operator.set_unusable_password()
        operator.save(update_fields=["is_active", "password"])
        log_access_change(request.user, operator, CHANGE, "لغو دسترسی ادمین سفارش")
    return redirect("operators")
