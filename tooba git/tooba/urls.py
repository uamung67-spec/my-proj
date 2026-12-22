from django.contrib.auth.views import LogoutView
from django.urls import path
from tooba.health import readiness

from tooba.panel import views
from tooba.catalog import views as catalog_views
from tooba.catalog.admin import catalog_admin
from tooba.payments import views as payment_views
from tooba.fulfillment import views as fulfillment_views
from tooba.cancellations import views as cancellation_views
from tooba.guidance import views as guidance_views
from tooba.shop import manual_views

urlpatterns = [
    path("healthz/", readiness, name="healthz"),
    path("", views.dashboard, name="dashboard"),
    path("login/", views.PanelLogin.as_view(), name="login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("operators/", views.operators, name="operators"),
    path("operators/<int:pk>/revoke/", views.revoke_operator, name="revoke_operator"),
    path("catalog/excel/", catalog_views.import_excel, name="catalog_import"),
    path("catalog/excel/template/", catalog_views.excel_template, name="catalog_template"),
    path("catalog/excel/<uuid:pk>/apply/", catalog_views.apply_excel, name="catalog_apply"),
    path("catalog/photos/<int:pk>/", catalog_views.photo_file, name="catalog_photo"),
    path("payments/receipts/<int:pk>/", payment_views.review_page, name="receipt_review"),
    path("payments/receipts/<int:pk>/image/", payment_views.receipt_image, name="receipt_image"),
    path("fulfillment/production/", fulfillment_views.production_queue, name="fulfillment_production"),
    path("fulfillment/shipping/", fulfillment_views.shipping_queue, name="fulfillment_shipping"),
    path("fulfillment/overdue/", fulfillment_views.overdue_list, name="fulfillment_overdue"),
    path("fulfillment/overdue/<int:pk>/ack/", fulfillment_views.acknowledge, name="fulfillment_acknowledge"),
    path("fulfillment/orders/<uuid:pk>/", fulfillment_views.order_page, name="fulfillment_order"),
    path("cancellations/", cancellation_views.queue, name="cancellation_queue"),
    path("cancellations/<uuid:pk>/", cancellation_views.case_page, name="cancellation_case"),
    path("cancellations/<uuid:pk>/image/", cancellation_views.refund_image, name="cancellation_refund_image"),
    path("guidance/care/<int:pk>/image/", guidance_views.care_image, name="guidance_care_image"),
    path("orders/manual/", manual_views.manual_order, name="manual_order"),
    path("orders/manual/<uuid:pk>/confirm/", manual_views.confirm_manual_order, name="manual_order_confirm"),
    path("orders/manual/<uuid:pk>/receipt/", manual_views.manual_receipt, name="manual_receipt"),
    path("catalog/", catalog_admin.urls),
]
