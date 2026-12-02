# Sahra · Seen Chart (س): progress report

*2 December 2026 · Data Warehouse & OLAP project, USTHB M1 (Dr. Abdelkader Berkani) · deadline 8 December*

- Code: https://github.com/nadir-zerg/sahra-data-warehouse (private)
- Site: https://sahra-seen-chart.vercel.app (shows "not connected" until the cloud database is set up)

---

## English

### The story
Sahra is a fictional Arab streaming company (films and series) in the 22 Arab League countries. Its CEO asked for one place to see the whole business. We built the data warehouse behind it and the dashboard on top, branded **Seen Chart (س)**. All people, titles and numbers are simulated.

### What is done

**1. The data warehouse (PostgreSQL 18)**
- Four schemas: `staging` (raw copies, all text) → `etl` (cleaning procedures, logs, rejects) → `dw` (the warehouse) → `mart` (materialized views).
- **Constellation schema:** 5 fact tables, one of each type from the course, sharing 10 conformed dimensions.
  - `fact_viewing`: transaction, 2.4 million playback sessions.
  - `fact_payment`: transaction, 630k payment attempts.
  - `fact_subscription_daily`: periodic snapshot.
  - `fact_server_health`: periodic snapshot, hourly per CDN server.
  - `fact_incident`: accumulating snapshot, with the date dimension playing three roles.
- **Hierarchies:**
  - Gregorian and Hijri calendars, with Ramadan and Eid flags.
  - City → country → region.
  - Device → OS → app version.
  - Error code → category → severity.
  - `dim_customer` is a Type 2 slowly changing dimension.
- **Additivity:** `dw.measure_catalog` records whether each measure is additive, semi-additive or non-additive. The future chatbot and MCP server will read it.
- **ETL in PL/pgSQL:**
  - Each run is logged step by step.
  - Country names arrive in 49 spellings (English, French, Arabic, codes) and are mapped to 22 countries.
  - Payment amounts with decimal commas are fixed.
  - 11,130 bad playback rows (duplicates, unknown titles, impossible durations) go to `etl.rejects` with their reason.
- **Physical design:**
  - `fact_viewing` is split into 44 monthly partitions.
  - BRIN indexes on dates, B-tree indexes on joins, partial indexes on errors and failed payments.
  - 8 materialized views, refreshed concurrently after each load.
- **Size:** 3.9 million raw rows in, 4.0 million warehouse rows out. The task required more than 1 million.
- **Planted stories for the presentation:**
  - Ramadan is the busiest season.
  - Cancellations spike after Eid.
  - The Cairo outage on finale night.
  - Silent churn in Algeria from carrier payment failures.
  - A bad Android TV release.
  - 25 "zombie" titles that were expensive and almost never watched.
  - The Egyptian pound devaluation.
  - The Gulf price rise.
  - Growth from the Mobile plan.

**2. The dashboard (Next.js, PC and mobile, 6 pages)**
- **Overview:** the CEO's morning briefing.
  - Headline sentence, Hijri date with the moon phase.
  - 8 key numbers, each with how it may be added up.
  - 6 live stories, a trend chart, top countries.
- **3D map of the Arab world:**
  - Countries raised by the chosen measure; city columns and CDN servers coloured by health.
  - A month-by-month timeline you can play, plus guided tours of the stories.
- **Audience & Content:**
  - The Ramadan clock: viewing by hour, Iftar, after Taraweeh, Suhoor.
  - The week-by-hour heatmap.
  - The two waves of cancellations after Eid.
  - Content cost against hours watched, with the 25 zombie titles.
- **Operations:**
  - Incidents with detection and repair times; drill down from an incident into the raw sessions.
  - A server-by-day health heatmap.
  - The Android TV release problem.
- **Finance:**
  - Recurring revenue by plan.
  - What exchange rates cost, per country, with the price history.
  - Failed payments by method and reason, including the Algeria carrier failures.
- **Under the hood:**
  - The pipeline and a clickable diagram of the constellation.
  - The last ETL run, step by step, and the dirty data with its rejected rows.
  - **X-Ray:** runs the same question two ways on the live database. The materialized view is about 2,000× faster, and partition pruning reads 1 month instead of 44.
  - Indexes, partitions, materialized views and the measure catalogue.

**3. Delivery**
- The code is in a private GitHub repository.
- A Vercel project deploys automatically on every push to `main`.
- Without a database, every page shows "The warehouse is not connected yet" instead of crashing.

### What remains
1. **Cloud database (needed for the live link).**
   - Create the new PostgreSQL database you mentioned (not Supabase) and send us its connection string.
   - We load the warehouse into it and set `DATABASE_URL` on Vercel.
   - If the free plan is too small, we can shrink the data while keeping more than 1M rows.
2. **AI layer:**
   - A semantic layer over the measure catalogue.
   - The **chatbot** (mandatory), using Gemini from Google AI Studio or Claude.
   - The **MCP server**: a link users add to their own AI tool. It refuses wrong totals, such as adding subscribers across days.
3. **Telegram bot:**
   - An alert when errors or server drops repeat in a short window.
   - A daily "yesterday" summary.
   - `/ask` to question the data.
4. **Extras we proposed:**
   - Chaos Mode: inject an incident and watch the dashboard react.
   - A "Why?" button on each number.
   - What-If simulations.
5. **Small fix:** the data generator never processes renewals on the 28th to the 30th of a month. The charts smooth over this; a proper fix means regenerating the data (about 6 minutes).
6. **Presentation (team):**
   - The 20-minute English story, the slide deck and the demo script.
   - Testing on PC and phones.
   - Who presents what.

### What we need from the team
- The new database's connection string.
- An AI API key (Gemini, Google AI Studio).
- A Telegram bot token, from @BotFather.
- Feedback after testing the pages.

---

## العربية

### القصة
"صحراء" شركة بث عربية خيالية (أفلام ومسلسلات) تعمل في 22 دولة من دول الجامعة العربية. طلب مديرها التنفيذي مكانًا واحدًا يرى فيه الشركة كلها. بنينا مستودع البيانات، ثم لوحة القيادة فوقه باسم **Seen Chart (س)**. كل الأشخاص والعناوين والأرقام محاكاة.

### ما أنجزناه

**1. مستودع البيانات (PostgreSQL 18)**
- أربعة مخططات: `staging` (نسخ خام، كل الأعمدة نصية) ← `etl` (إجراءات التنظيف والسجلات والمرفوضات) ← `dw` (المستودع) ← `mart` (العروض المادية).
- **مخطط كوكبة (Constellation):** 5 جداول حقائق، واحد من كل نوع درسناه، تتشارك 10 أبعاد موحدة.
  - `fact_viewing`: حقيقة معاملات، 2.4 مليون جلسة مشاهدة.
  - `fact_payment`: حقيقة معاملات، 630 ألف محاولة دفع.
  - `fact_subscription_daily`: لقطة دورية.
  - `fact_server_health`: لقطة دورية لكل خادم CDN كل ساعة.
  - `fact_incident`: لقطة تراكمية، ويؤدي فيها بُعد التاريخ ثلاثة أدوار.
- **التسلسلات الهرمية:**
  - التقويم الميلادي والهجري مع رمضان والعيد.
  - المدينة ← الدولة ← المنطقة.
  - الجهاز ← النظام ← الإصدار.
  - رمز الخطأ ← الفئة ← الخطورة.
  - `dim_customer` بُعد متغير ببطء من النوع الثاني (SCD2).
- **قابلية الجمع:** الجدول `dw.measure_catalog` يحدد لكل مقياس هل هو قابل للجمع أو شبه قابل أو غير قابل. سيقرؤه الشات بوت وخادم MCP لاحقًا.
- **ETL بلغة PL/pgSQL:**
  - كل تشغيل يُسجَّل خطوة بخطوة.
  - أسماء الدول تصل بـ 49 كتابة مختلفة (إنجليزي، فرنسي، عربي، رموز) وتُوحَّد إلى 22 دولة.
  - تصحيح المبالغ المكتوبة بفاصلة عشرية.
  - رفض 11,130 سطر مشاهدة خاطئ (مكرر، عنوان غير موجود، مدة مستحيلة) وحفظها في `etl.rejects` مع السبب.
- **التصميم الفيزيائي:**
  - تقسيم `fact_viewing` إلى 44 قسمًا شهريًا.
  - فهارس BRIN على التواريخ، وB-tree على الربط، وفهارس جزئية على الأخطاء والمدفوعات الفاشلة.
  - 8 عروض مادية تُحدَّث بعد كل تحميل.
- **الحجم:** 3.9 مليون سطر خام تدخل، و4.0 مليون سطر في المستودع. المطلوب أكثر من مليون.
- **قصص مزروعة في البيانات للعرض:**
  - رمضان ذروة السنة.
  - موجة الإلغاءات بعد العيد.
  - انقطاع القاهرة ليلة الحلقة الأخيرة.
  - الانسحاب الصامت في الجزائر بسبب فشل الدفع عبر شركات الاتصال.
  - إصدار سيئ لتطبيق Android TV.
  - 25 عنوانًا "زومبي": مكلفة ولا يشاهدها أحد تقريبًا.
  - انخفاض الجنيه المصري.
  - رفع أسعار الخليج.
  - النمو بفضل الباقة المحمولة.

**2. لوحة القيادة (Next.js، للحاسوب والهاتف، 6 صفحات)**
- **النظرة العامة:** موجز المدير الصباحي.
  - جملة رئيسية، والتاريخ الهجري مع طور القمر.
  - 8 أرقام أساسية، وكل رقم يوضح كيف يُجمع.
  - 6 قصص حية، ومنحنى الاتجاه، وأهم الدول.
- **خريطة ثلاثية الأبعاد للعالم العربي:**
  - الدول ترتفع حسب المقياس المختار، مع أعمدة للمدن وخوادم ملونة حسب حالتها.
  - شريط زمني شهري يمكن تشغيله، وجولات موجهة على القصص.
- **الجمهور والمحتوى:**
  - "ساعة رمضان": المشاهدة حسب الساعة، الإفطار، بعد التراويح، السحور.
  - خريطة حرارية للأسبوع حسب الساعة.
  - موجتا الإلغاء بعد العيد.
  - تكلفة المحتوى مقابل ساعات المشاهدة، مع العناوين الزومبي.
- **العمليات:**
  - الحوادث مع زمن الاكتشاف والإصلاح، والتعمق من حادثة إلى الجلسات الخام.
  - خريطة صحة الخوادم يومًا بيوم.
  - مشكلة إصدار Android TV.
- **المالية:**
  - الإيراد المتكرر حسب الباقة.
  - ما تكلفه أسعار الصرف لكل دولة، مع سجل الأسعار.
  - المدفوعات الفاشلة حسب الطريقة والسبب، ومنها فشل الدفع عبر شركات الاتصال في الجزائر.
- **ما وراء الكواليس:**
  - مسار البيانات، ومخطط تفاعلي للكوكبة.
  - آخر تشغيل ETL خطوة بخطوة، والبيانات المتسخة مع الأسطر المرفوضة.
  - **X-Ray:** ينفذ السؤال نفسه بطريقتين على قاعدة البيانات الحية. العرض المادي أسرع بنحو 2000 مرة، والتقسيم يقرأ شهرًا واحدًا بدل 44.
  - الفهارس والأقسام والعروض المادية وكتالوج المقاييس.

**3. التسليم**
- الكود في مستودع GitHub خاص.
- مشروع Vercel يُنشر تلقائيًا مع كل دفع إلى `main`.
- إذا لم تكن قاعدة البيانات متصلة، تعرض كل صفحة رسالة "المستودع غير متصل بعد" بدل أن تتعطل.

### ما تبقى
1. **قاعدة بيانات سحابية (ضرورية ليعمل الرابط):**
   - أنشئوا قاعدة PostgreSQL الجديدة التي ذكرتموها (ليست Supabase) وأرسلوا لنا رابط الاتصال.
   - نحمّل المستودع فيها، ثم نضع `DATABASE_URL` في Vercel.
   - إذا كانت الخطة المجانية صغيرة، نصغّر البيانات مع إبقاء أكثر من مليون سطر.
2. **طبقة الذكاء الاصطناعي:**
   - طبقة دلالية فوق كتالوج المقاييس.
   - **الشات بوت** (إلزامي)، عبر Gemini من Google AI Studio أو Claude.
   - **خادم MCP:** رابط يضيفه المستخدم إلى أداة الذكاء الاصطناعي الخاصة به، ويرفض الجمع الخاطئ مثل جمع المشتركين عبر الأيام.
3. **بوت تيليغرام:**
   - تنبيه عندما تتكرر الأخطاء أو سقوط الخوادم في فترة قصيرة.
   - ملخص يومي عن "الأمس".
   - الأمر `/ask` لطرح الأسئلة على البيانات.
4. **الإضافات المقترحة:**
   - وضع الفوضى (Chaos Mode): نحقن حادثة ونشاهد اللوحة تتفاعل.
   - زر "لماذا؟" على كل رقم.
   - محاكاة "ماذا لو؟".
5. **إصلاح صغير:** مولّد البيانات لا يعالج التجديدات من يوم 28 إلى 30 من كل شهر. الرسوم تخفي ذلك بالتنعيم، والحل الصحيح إعادة توليد البيانات (نحو 6 دقائق).
6. **العرض (على الفريق):**
   - القصة بالإنجليزية لمدة 20 دقيقة، والشرائح، وسيناريو العرض الحي.
   - الاختبار على الحاسوب والهواتف.
   - توزيع الأدوار بين المقدمين.

### ما نحتاجه من الفريق
- رابط الاتصال بقاعدة البيانات الجديدة.
- مفتاح API للذكاء الاصطناعي (Gemini من Google AI Studio).
- رمز بوت تيليغرام من @BotFather.
- ملاحظاتكم بعد اختبار الصفحات.
