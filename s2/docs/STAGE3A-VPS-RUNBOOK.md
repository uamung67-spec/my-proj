# Runbook مرحلهٔ ۳-الف — اجرای واقعی روی VPS تازه

> هدف: اولین مسیر واقعی end-to-end (پنل ← Agent ← Xray ← کلاینت) با شواهد قابل تکرار.
> این سند فقط برای **VPS تست تازه** است. هیچ رمز SSH، کلید خصوصی REALITY، توکن enroll یا UUID کامل را برای کسی (از جمله تیم توسعه) نفرستید.

## ۰) پیش‌نیازها

| مورد | الزام | دلیل |
|---|---|---|
| پنل | از VPS با **HTTPS معتبر** (گواهی واقعی، بدون `-k`) قابل دسترس باشد | Installer و Agent فقط `--proto '=https'` را می‌پذیرند |
| `PUBLIC_PANEL_URL` | در `.env` پنل برابر origin عمومی (مثلاً `https://panel.example.org`) | Origin در مودال ثبت‌نام از همین مقدار ساخته می‌شود |
| پیش‌نمایش موقت | فقط برای smoke test؛ دیتابیس پیش‌نمایش پایدار نیست | برای تست چندروزه پنل را روی دامنهٔ خودتان بالا بیاورید |
| VPS | Debian 12 یا Ubuntu 22.04/24.04 تازه، systemd، x86_64 یا arm64 | Installer روی Xray موجود اجرا نمی‌شود |
| پورت | TCP/443 در فایروال provider باز و آزاد | REALITY روی 443 |
| `PUBLIC_HOST` | IPv4 عمومی یا رکورد A با **DNS only** (ابر خاکستری) | REALITY خام از پشت CDN عادی کار نمی‌کند |
| IPv6 | فعلاً برای `PUBLIC_HOST` رکورد AAAA **نسازید** | inbound فقط `0.0.0.0` گوش می‌دهد (پوشش IPv6 = مرحلهٔ ۵) |
| SNI | دامنهٔ خارجی با TLS 1.3 + H2 (پیش‌فرض `www.microsoft.com`) | در گام ۴ با `xray tls ping` بررسی می‌شود |

## ۱) انتقال فایل‌ها به `/root/sonic-kit/`

روی سیستم خودتان (از ریشهٔ مخزن):

```bash
sha256sum scripts/install-xray-node.sh scripts/sonic-node-agent.sh scripts/sonic-node-agent.service
scp scripts/install-xray-node.sh scripts/sonic-node-agent.sh scripts/sonic-node-agent.service root@VPS_IP:/root/
```

روی VPS:

```bash
install -d -o root -g root -m 0700 /root/sonic-kit
install -o root -g root -m 0700 /root/install-xray-node.sh /root/sonic-kit/
install -o root -g root -m 0600 /root/sonic-node-agent.sh /root/sonic-node-agent.service /root/sonic-kit/
rm -f /root/install-xray-node.sh /root/sonic-node-agent.sh /root/sonic-node-agent.service
sha256sum /root/sonic-kit/*     # باید دقیقاً با خروجی سیستم خودتان یکی باشد
```

> Installer بررسی می‌کند پوشه و فایل‌ها مالک `root` باشند؛ در غیر این صورت متوقف می‌شود.

## ۲) ثبت نود در پنل و صدور توکن

1. با `super_admin` وارد شوید ← **نودها** ← افزودن نود: `transportMode = reality`، `host = PUBLIC_HOST`، `port = 443`، `sni`، `inboundTag = vless-reality-in`.
2. روی **ثبت‌نام Agent** بزنید. مودال دو چیز جدا می‌دهد:
   - **دستور نصب بدون توکن** (قابل کپی، بی‌خطر در history)
   - **توکن یک‌بارمصرف ۲۴ ساعته** (فقط یک بار نمایش داده می‌شود)
3. توکن را در هیچ چت، فایل یا دستوری قرار ندهید؛ فقط در prompt مخفی Installer paste کنید.

## ۳) اجرای Installer روی VPS

```bash
sudo PANEL_URL='https://PANEL.domain' PUBLIC_HOST='node.domain' SNI='www.microsoft.com' PORT=443 INBOUND_TAG='vless-reality-in' bash /root/sonic-kit/install-xray-node.sh
```

خروجی مورد انتظار: `[1/7]` تا `[7/7]` و پیام `Installation complete. Secrets were not printed.`
در گام `[5/7]` توکن را در prompt مخفی paste کنید.

اگر خطا داد: پیام خطا را بفرستید (Installer هیچ سکرتی چاپ نمی‌کند). اگر خطا قبل از enroll باشد، Xray خودکار متوقف می‌شود.

## ۴) بررسی‌های امنیتی و سلامت روی VPS

```bash
systemctl is-active xray sonic-node-agent
ss -ltnp | grep -E ':443 |:10085 '                  # 10085 فقط روی 127.0.0.1
stat -c '%U:%G %a %n' /usr/local/etc/xray/config.json /etc/sonic-agent /etc/sonic-agent/agent.token
#   انتظار: root:xray 640 ، root:root 700 ، root:root 600
ps -o user= -C xray                                  # انتظار: xray (نه root، نه nobody)
history | grep -ciE 'enroll|token'                   # انتظار: 0
journalctl -u sonic-node-agent -n 40 --no-pager      # نباید توکن یا کلید در لاگ باشد
/usr/local/bin/xray tls ping www.microsoft.com | head -20   # TLS 1.3 + H2 برای SNI
```

از سیستمی **بیرون از VPS**:

```bash
nc -vz -w 4 VPS_IP 10085                             # باید رد شود (API عمومی نیست)
curl -sv --resolve www.microsoft.com:443:VPS_IP https://www.microsoft.com -o /dev/null 2>&1 | grep -E 'subject:|issuer:'
#   باید گواهی واقعی مقصد SNI را نشان دهد (استتار REALITY)
```

## ۵) heartbeat در پنل

- Agent هر **۴۵ ثانیه** یک چرخه دارد (`INTERVAL=45`).
- ظرف ۱–۲ دقیقه کارت نود باید «موتور آماده»، `xray Xray 26.11.9 …` و زمان تازهٔ agent را نشان دهد.
- متریک CPU/RAM فقط با heartbeat تازه نمایش داده می‌شود.

## ۶) کانفیگ تست و ورود کاربر به هسته

1. در **کانفیگ‌ها** یک کانفیگ Sonic Direct کوچک بسازید (مثلاً ۲ GB، ۱ روز) روی همین نود.
2. پس از یک چرخهٔ Agent روی VPS:

```bash
/usr/local/bin/xray api inbounduser --server=127.0.0.1:10085 -tag=vless-reality-in | jq -r '.users[].email'
#   انتظار: sonic-<uuid>@client   (UUID اعتبارنامه است؛ هنگام گزارش، وسط آن را با *** بپوشانید)
```

## ۷) اتصال واقعی کلاینت

صفحهٔ مرورگر ساب: `https://PANEL/sub/<token>` (دکمهٔ «مشاهدهٔ صفحهٔ اشتراک» در لیست کانفیگ‌ها). آدرس‌های قابل import برای کلاینت:

| کلاینت | URL | نکته |
|---|---|---|
| v2rayN (Custom JSON) | `https://PANEL/api/sub/<token>/custom` | Subscription group → Update → انتخاب profile |
| Happ / v2rayNG / Hiddify | `https://PANEL/api/sub/<token>/raw` | لینک‌های `vless://` |

> هشدار: دکمهٔ کپی در لیست کانفیگ‌ها آدرس صفحهٔ HTML (`/sub/<token>`) را کپی می‌کند؛ آن را مستقیم در v2rayN وارد نکنید. از آدرس‌های جدول بالا (یا دکمه‌های صفحهٔ ساب) استفاده کنید.

بررسی: real delay test، باز کردن چند سایت، و ثبت نسخهٔ کلاینت و سیستم‌عامل.

## ۸) ثبت مصرف (`usedGb`)

1. از داخل تونل حدود ۲۰۰ MB دانلود کنید (مثلاً دو بار `https://speed.cloudflare.com/__down?bytes=100000000`؛ این endpoint بیش از ۱۰۰ MB را رد می‌کند).
2. روی VPS شمارندهٔ خام:

```bash
/usr/local/bin/xray api statsquery --server=127.0.0.1:10085 -pattern 'user>>>' | jq '[.stat[]?|(.value|tonumber)]|add'
```

3. ظرف ۱–۲ چرخه، `usedGb` کانفیگ در پنل باید تقریباً برابر uplink+downlink باشد.
   - در تست محلی دیده شد شمارنده برای یک جریان باز Vision گاهی **تا بسته‌شدن اتصال به‌روز نمی‌شود**؛ اگر عدد عقب بود، بعد از قطع دانلود دوباره بررسی کنید و زمان‌ها را ثبت کنید.

## ۹) تست restart هسته و reboot

```bash
systemctl restart xray
/usr/local/bin/xray api inbounduser --server=127.0.0.1:10085 -tag=vless-reality-in | jq '.users|length'   # بلافاصله: 0
sleep 60; /usr/local/bin/xray api inbounduser --server=127.0.0.1:10085 -tag=vless-reality-in | jq '.users|length'   # پس از resync: 1
```

سپس `reboot` کامل VPS. انتظار: هر دو سرویس بالا می‌آیند، کاربر resync می‌شود، **لینک ساب عوض نمی‌شود** و کلاینت بدون import مجدد وصل می‌شود.

## ۱۰) تست رفتار واقعی `rmu` حین دانلود فعال (مهم‌ترین تست)

آماده‌سازی: دو کانفیگ تست (A و B) روی دو دستگاه/پروفایل.

1. روی A یک دانلود طولانی شروع کنید (فایل ۱ GB از یک CDN، یا ویدیوی 4K).
2. روی B یک دانلود یا ویدیوی هم‌زمان اجرا کنید.
3. روی VPS پایش را باز نگه دارید:

```bash
journalctl -fu sonic-node-agent
watch -n 2 "ss -tn state established '( sport = :443 )' | wc -l"
```

4. در پنل کانفیگ **A** را قطع کنید و زمان‌ها را ثبت کنید:
   - `T0` کلیک قطع ← بلافاصله `/api/sub/<tokenA>/raw` باید بسته باشد
   - `T1` اعمال `rmu` توسط Agent (لاگ Agent / حذف email از `inbounduser`)
   - `T2` توقف واقعی دانلود A (اگر متوقف شد)
5. ثبت کنید:
   - آیا دانلود باز A بعد از `T1` ادامه داشت؟ تا چه زمانی و چند MB؟
   - reconnect دستی A (اتصال جدید) باید **رد شود**.
   - B نباید هیچ اختلالی ببیند.
   - شمارندهٔ email کاربر A پس از `T1` (و پس از بسته‌شدن دانلود) چقدر رشد کرد؟

> انتظار بر اساس شواهد محلی (`scripts/stage3a-real-xray.test.ts`، Xray رسمی 26.11.9، ۳ اجرای پایدار): جریان باز پس از `rmu` با همان سرعت ادامه می‌یابد (~۴٫۸ MB در ۴ ثانیه)، اتصال جدید رد می‌شود و کاربر دوم سالم است. این تست VPS برای تأیید روی شبکهٔ واقعی است.

## ۱۱) گزارش برگشتی (بدون سکرت)

لطفاً این موارد را بفرستید:

1. توزیع/نسخهٔ OS، معماری، `uname -r`
2. خروجی کامل Installer (سکرتی ندارد)
3. خروجی‌های گام ۴ (API فقط loopback، مجوزها، کاربر سرویس، `nc` بیرونی، گواهی استتار)
4. اسکرین‌شات کارت نود (heartbeat)
5. نتیجهٔ اتصال در v2rayN و Happ (نسخه + OS)
6. اعداد گام ۸ (پنل در برابر شمارندهٔ خام)
7. نتیجهٔ گام ۹
8. جدول زمانی `T0/T1/T2` و مشاهدات گام ۱۰
9. خروجی `zgrep -c CONFIG_INET_DIAG_DESTROY=y /boot/config-$(uname -r)` (برای انتخاب استراتژی قطع واقعی)

## بازگشت / پاک‌سازی VPS تست

```bash
systemctl disable --now sonic-node-agent xray
rm -f /etc/systemd/system/sonic-node-agent.service /etc/systemd/system/xray.service /usr/local/bin/sonic-node-agent.sh /usr/local/bin/xray
rm -rf /usr/local/etc/xray /usr/local/share/xray /etc/sonic-agent /var/lib/sonic-agent
systemctl daemon-reload
```

> ثبت‌نام دوباره یک نود قبلاً ثبت‌شده عمداً از UI مسدود است (`409`). فعلاً برای ثبت دوباره، یک نود جدید در پنل بسازید. چرخش امن اعتبارنامهٔ Agent یک گپ شناخته‌شده است.
