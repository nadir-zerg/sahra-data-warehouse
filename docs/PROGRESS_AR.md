# Sahra · Seen Chart (س) — أين وصلنا؟ (3 ديسمبر 2026)

> التسليم: 8 ديسمبر. الرابط المباشر: https://sahra-seen-chart.vercel.app
> هذا الملف ثلاثة أجزاء: (1) التقدّم، (2) شرح كل صفحة، (3) كل درس من ملفات الأستاذ وكيف طبّقناه، وما ينقص، مع أرقام السرعة التي سيُحاسَب عليها المشروع.

---

## 1. التقدّم

### ما أُنجز ✅

| الجزء | الحالة |
|---|---|
| مستودع البيانات (PostgreSQL 18) | 4 مخططات: staging → etl → dw → mart. قرابة 3.95 مليون صف في المستودع (2.45 مليون جلسة مشاهدة) |
| ETL كامل | `CALL etl.run_full_load()` في 3 د 51 ث، مع سجل تحميل وجدول للصفوف المرفوضة (11,130 صف) |
| 6 صفحات داشبورد | Overview، Map 3D، Audience & Content، Operations، Finance، Under the hood — تعمل على الحاسوب والهاتف |
| النشر | Vercel (فرانكفورت) + قاعدة Aiven مجانية (فرانكفورت، 505 MB من 1 GB) — كل الصفحات تعمل بالبيانات الحقيقية |
| X-Ray | يقيس استعلامين جنباً إلى جنب على القاعدة الحية ويعرض الفرق |
| Chatbot «Ask Sahra» | مكتوب ومحفوظ محلياً، **لم يُختبر بعد**: ينقصه مفتاح Gemini |

### ما بقي ⏳

| المهمة | التقدير |
|---|---|
| تطبيق التصميم الجديد (Design System v2، الملف `docs/DESIGN_SYSTEM.md`) | يوم واحد |
| اختبار الـ chatbot ونشره (بعد إضافة `GEMINI_API_KEY`) | نصف يوم |
| خادم MCP | نصف يوم |
| بوت Telegram (تنبيهات + ملخص يومي + /ask) | نصف يوم |
| الإضافات: زر «Why?»، What-If، Chaos Mode | يوم (حسب الوقت) |
| العرض: السيناريو (الشركة التي طلبت المشروع)، الشرائح، تدريبان كاملان | يوم واحد |

### ملاحظتان تقنيتان

- النسخة على الإنترنت **بلا 4 فهارس كبيرة** (مفتاح جلسات المشاهدة وفهرسَي العميل والمحتوى ومفتاح صحة الخوادم)، لتتّسع في 1 GB مجاناً. الصفحات لا تستعملها، لكن النسخة المحلية الكاملة هي المرجع لشرح التصميم الفيزيائي.
- Aiven جعل القاعدة في وضع «قراءة فقط» لأن القرص شبه ممتلئ. لا يؤثر على الموقع لأنه يقرأ فقط.

---

## 2. شرح كل صفحة: لمن هي وما السؤال الذي تجيب عنه

| الصفحة | لمن | السؤال الذي تجيب عنه | ما بداخلها | مفاهيم المقياس |
|---|---|---|---|---|
| **Overview** `/` | المدير العام (CEO) | «كيف حال الشركة اليوم مقارنة بالسنة الماضية؟» | مؤشرات رئيسية (مشتركون، MRR، ساعات، إيراد) مع المقارنة؛ منحنى ثلاث سنوات مع أشرطة رمضان؛ «ما تقوله البيانات»؛ مصادر الإيراد | measures قابلة للجمع وشبه قابلة للجمع، roll-up زمني، dim_date الهجري |
| **Arab World Map** `/map` | المدير العام، التوسّع | «أين ننمو وأين نخسر؟» | خريطة ثلاثية الأبعاد للعالم العربي بسبعة مقاييس (مشتركون، إيراد، ساعات، ARPU، churn، أخطاء التشغيل، فشل الدفع) | slice/dice جغرافي، drill-down بلد ← مدينة، dim_geography |
| **Audience & Content** `/audience` | المحتوى والتسويق | «متى يشاهد الناس؟ ماذا يحدث بعد العيد؟ أي عمل يستحق ثمنه؟» | ساعة رمضان (24 ساعة: الإفطار، بعد التراويح، السحور)، موجة العيد (إلغاءات ×3.2)، قيمة المحتوى (تكلفة/ساعة مشاهدة، الأعمال «الميتة») | pivot (يوم × ساعة)، dim_hour، التقويم الهجري في dim_date، mv_content_performance |
| **Operations** `/operations` | الفريق التقني | «هل الخدمة تعمل؟ ما سبب الأعطال؟» | الحوادث (MTTD/MTTR)، نبض شبكة CDN، إصدار تطبيق Android TV الذي أبطأ التشغيل، سجل الحوادث | accumulating snapshot (fact_incident)، periodic snapshot (fact_server_health)، فهرس جزئي للأخطاء |
| **Finance** `/finance` | المدير المالي | «كم نجني فعلاً؟ ماذا تأخذ أسعار الصرف؟ لماذا تفشل المدفوعات؟» | MRR حسب الخطة، أثر أسعار الصرف (22 عملة)، المدفوعات الفاشلة حسب البلد والوسيلة | semi-additive (MRR آخر يوم)، non-additive (النسب)، fact_payment |
| **Under the hood** `/warehouse` | الأستاذ ولجنة التقييم | «كيف بُني المستودع ولماذا هو سريع؟» | خط الأنابيب، الـ constellation التفاعلية، آخر تحميل ETL (Gantt)، البيانات القذرة والمرفوضة، **X-Ray**، الأقسام والفهارس والـ MViews، كتالوج المقاييس | كل المقياس في صفحة واحدة — هذه صفحة الدفاع عن المشروع |
| **Ask Sahra** `/ask` (جديدة) | أي مسؤول | «اسأل بلغتك واحصل على الرقم والرسم والـ SQL» | سؤال ← SQL على طبقة دلالية ← حارس الجمع (additivity guard) ← إجابة | semantic layer، قواعد الجمع، OLAP عبر SQL |

---

## 3. الدروس وكيف طبّقناها (حسب ملفات الأستاذ)

> المصادر: الفصل 1 «Decision Support»، الفصل 2 «Warehouse Architecture»، الفصل 3 «Multidimensional Modeling»، TP1، PW3.
> الأستاذ يعمل بـ **Oracle 19c**، ونحن نعمل بـ **PostgreSQL 18**. لكل أمر Oracle في الدروس كتبتُ ما يقابله عندنا، لأن اللجنة ستسأل عن هذا.

### الفصل 1 — Introduction to Decision Support Systems

| ما قاله الدرس | كيف طبّقناه |
|---|---|
| **دورة القرار عند Simon:** Intelligence ← Design ← Choice ← Evaluation | هي هيكل العرض نفسه. Overview والخريطة = **Intelligence** (أين المشكلة؟). What-If (قادم) = **Design** (بدائل). القرار = **Choice**. موجة العيد ومنحنى ما بعد العرض = **Evaluation** |
| **مثال الدرس: قرار الاحتفاظ بالعملاء (retention)** | نفس قصتنا تماماً: «بعد العيد يغادرون». الإلغاءات ×3.2 في 12 يوماً بعد العيد، فأيّ شريحة نستهدف بعرض؟ |
| **«أكثر بيانات لا يعني أفضل» (relevance filter)** | كل صفحة تجيب عن سؤال واحد لمسؤول واحد، وليست مكبّاً للأرقام |
| **مستخدمون مختلفون يحتاجون رؤية مشتركة** + **Distribution: role-based views** | صفحة لكل دور: CEO (Overview، Map)، المحتوى (Audience)، التقنيون (Operations)، المالية (Finance) |
| **4 وظائف: Collection, Integration, Distribution, Presentation** + Administration | Collection = staging؛ Integration = etl ← dw؛ Distribution = marts لكل صفحة؛ Presentation = الداشبورد؛ Administration = `etl.load_run` و`load_log` |
| **المصادر غير المتجانسة** (نفس المعلومة بأشكال مختلفة: `003` و`3`، تواريخ بصيغتين) | البلد مكتوب بـ 49 طريقة ووُحّد إلى رمز ISO؛ مبالغ بفاصلة عشرية `12,5`؛ مدن غير منسّقة؛ 22 عملة حُوّلت إلى الدولار |
| **Metadata = المعجم المشترك (data catalog)** | `dw.measure_catalog` (كل مقياس: تعريفه، وحدته، درجة جمعه) + صفحة Under the hood + الطبقة الدلالية للـ chatbot |
| **الخصائص الست:** subject-oriented, integrated, time-variant, non-volatile, summarized, queryable | موضوعات لا تطبيقات (مشاهدة، دفع، اشتراك، خوادم، حوادث)؛ 3 سنوات يومياً + SCD2؛ يُعاد التحميل بالـ ETL فقط؛ 8 MViews ملخّصة؛ X-Ray والـ chatbot للاستعلام |
| **«لا تجمع عدد الموظفين عبر الأشهر» (headcount)** | عدد المشتركين وMRR شبه قابلين للجمع: نأخذ آخر يوم، وحارس الـ chatbot يرفض جمعها عبر الزمن |
| **المكعب، الشريحة، الـ pivot، المجاميع «if additive»، الهرميات** | انظر عمليات OLAP في الفصل 3 |
| **OLTP مقابل OLAP** | المصادر (CRM، الفوترة، المشغّل) = OLTP؛ مستودعنا = OLAP: تاريخي، ملخّص، للقراءة فقط بين التحميلات |
| **12 قاعدة Codd لـ OLAP** (منها *Reporting performance*) | السرعة مقيسة في الجدول أدناه. Multi-user: موقع عام. Intuitive interaction: الخريطة والـ chatbot |

### الفصل 2 — Architectures and Operation

| ما قاله الدرس | كيف طبّقناه |
|---|---|
| **3 معماريات:** central warehouse، dependent marts، independent marts | **مستودع مركزي + marts تابعة (dependent)**: `dw` هو المستودع، و`mart` فيه 8 marts تُبنى منه. لم نختر independent marts لأن الدرس يحذّر من «أجوبة متناقضة» |
| **ODS كمنطقة تحضير** (clean, merge, standardize, deduplicate) | مخطط `staging` = الـ ODS: نسخ خام، كل الأعمدة نص |
| **Load manager / Warehouse manager / Query manager** | Load manager = `etl.run_full_load()`؛ Warehouse manager = `04_physical.sql` (فهارس) و`05_marts.sql` (ملخّصات) وANALYZE؛ Query manager = طبقة `lib/` في الموقع + الطبقة الدلالية |
| **Detailed / lightly summarized / highly summarized** | تفصيلي = `dw.fact_*`؛ ملخّص خفيف = `mv_server_daily` و`mv_daily_kpi` (يومي)؛ ملخّص عالٍ = `mv_country_month` و`mv_geo_rollup` |
| **التحويلات:** decode fields، convert units/dates، split، merge | توحيد رموز البلدان، تحويل العملات بسعر يومي، تحويل `12,5` إلى `12.5`، `initcap(trim(city))` |
| **Entity resolution + سياسات التعارض** (Trust your friends / Keep up to date / Cry with the wolves) | إزالة تكرار الجلسات بـ `row_number() OVER (PARTITION BY session_id ORDER BY loaded_at)`: نحتفظ بالنسخة الأولى المحمّلة. جدول `etl.country_alias` يربط كل كتابة بالكيان نفسه |
| **Full مقابل incremental extraction** و**3 أنماط تحميل** (initial، incremental، full refresh) | الثلاثة: **initial load + full refresh** (`CALL etl.run_full_load()`) و**تحميل تزايدي يومي** (`CALL etl.run_incremental_load()` في `08_incremental.sql`): استخراج اليوم الجديد فقط (batch_id = run_id)، نفس قواعد التنظيف والرفض، حذف اليوم قبل إعادة تحميله (idempotent)، ثم `REFRESH MATERIALIZED VIEW CONCURRENTLY`. يشغّله **pg_cron** داخل قاعدة البيانات كل يوم 05:00 UTC |
| **التحميل الأولي: عطّل الفهارس والمفاتيح الأجنبية ثم أعد بناءها** | هذا ما نفعله: `04_physical.sql` يُنفَّذ **بعد** التحميل الكبير (`etl.drop_physical()` ثم البيانات، ثم المفاتيح والفهارس) |
| **قائمة التحقق:** وقت هادئ، جودة، **الأبعاد قبل الحقائق** | Gantt في Under the hood يُظهر الترتيب: الأبعاد أولاً، ثم الحقائق، ثم الفهارس والـ MViews؛ الجودة: `etl.rejects` (11,130 صفاً مع السبب) |
| **Information delivery:** Reporting، OLAP، Data mining | Reporting = الصفحات؛ OLAP = الخريطة والفلاتر والـ chatbot؛ Data mining = «ما تقوله البيانات» (اكتشاف الأعمال الميتة، إصدار Android TV البطيء) |
| **سؤال what-if من الدرس** («ماذا يحدث لو ارتفعت الأسعار 3.5%؟») | ميزة **What-If** المخطّطة هي هذا السؤال بالضبط على بياناتنا: «ماذا لو رفعنا سعر Premium 10%؟» |

### الفصل 3 — Multidimensional Modeling

**المفاهيم والنماذج**

| ما قاله الدرس | كيف طبّقناه |
|---|---|
| **Fact، measure، dimension، parameter** (WHERE / GROUP BY / labels) | 5 facts، 21 مقياساً في الكتالوج، 10 أبعاد |
| **Grain أولاً** (Exercise 1.1: «سطر واحد في الإيصال») | لكل جدول grain معلن: جلسة تشغيل، محاولة دفع، يوم × خطة × مدينة، ساعة × خادم، حادث |
| **Hierarchies (finer than)، multiple hierarchies** | dim_date فيه **3 هرميات**: يوم ← شهر ← سنة، يوم ← أسبوع، والهجري يوم ← شهر هجري ← سنة هجرية. dim_geography: مدينة ← بلد ← منطقة |
| **Degenerate dimension** (رقم الإيصال في الحقيقة دون جدول) | `session_id` في fact_viewing، `payment_id` في fact_payment، `incident_id` في fact_incident |
| **Junk dimension** (Exercise 3.2) | ⚠️ غير مستعمل؛ المرشّح: `status`، `is_renewal`، `attempt_no` في fact_payment |
| **Role-playing dates** (Exercise 1.5: order/picked/delivered) | `fact_incident`: بداية، اكتشاف، حل ← نفس dim_date ثلاث مرات، ومنها MTTD وMTTR. وهو أيضاً **accumulating snapshot** مثل Exercise 1.5 |
| **Surrogate keys إلزامية** (أسرع 3×، SCD2، عزل المصادر) | كل بُعد بمفتاح `int`/`smallint`؛ مفتاح التاريخ `YYYYMMDD` كما في Solution 3.1 |
| **SCD Type 2** (Valid_From، Valid_To في Dim_Guest) | `dim_customer`: `valid_from`، `valid_to`، `is_current`، `version` عند تغيّر المدينة |
| **Star / Snowflake / Constellation** + جدول المقارنة | **Constellation** (5 حقائق) بأبعاد **star** (غير منظَّمة). Solution 2.4: «Star wins decisively». أبعادنا صغيرة (أكبرها 62k صف) فلا مبرّر للـ snowflake |
| **Conformed dimensions + drill-across** («لا تربط حقيقتين مباشرة، اجمع كل واحدة ثم FULL OUTER JOIN») | `mart.mv_country_month` يطبّق هذا حرفياً: كل حقيقة تُجمع وحدها حسب (شهر، بلد)، ثم الربط على المفاتيح المشتركة |
| **Additivity:** additive / semi-additive / non-additive + جدول القرار | `dw.measure_catalog` يحدد الدرجة والأبعاد الممنوعة لكل مقياس. فخّ «Drop Call Rate» في Solution 1.3 = نسبة الأخطاء ونسبة الإكمال عندنا: نعيد حسابها مرجّحة، والـ chatbot يرفض جمعها |
| **Bank balance across 30 days = خطأ** (Solution 1.4) | MRR وعدد المشتركين: «آخر يوم» أو متوسط الأيام، كما في الدرس بالضبط |

**OLAP: العمليات والمعماريات**

| العملية | أين |
|---|---|
| **Roll-up / Drill-down** | المنحنيات يوم ← شهر ← سنة؛ `mv_geo_rollup` بـ `GROUP BY ROLLUP (region, country, city)`؛ الخريطة: بلدان ومدن |
| **Slice** | «رمضان فقط»، «Android TV فقط» |
| **Dice** | بلد × وسيلة دفع × شهر في Finance |
| **Pivot** | ساعة رمضان وجدول الحرارة: يوم الأسبوع × الساعة |

- **ROLAP / MOLAP / HOLAP:** نحن **ROLAP** (جداول علائقية star). الـ MViews تلعب دور الملخّصات المحسوبة مسبقاً، فالنتيجة تشبه **HOLAP** (Solution 3.5): ملخّصات سريعة للوحات المدير، وتفاصيل في جداول الحقائق.
- **حسابات MOLAP** (العنوان الخطي، sparsity): لم نطبّقها لأننا لسنا MOLAP. مثال على sparsity عندنا: 44 شهراً × 57 مدينة × 1,290 عملاً × 40 جهازاً ≈ 129 مليون خلية ممكنة، المملوء منها أقل بكثير. ROLAP لا يخزّن الخلايا الفارغة، وهذه ميزته حسب جدول المقارنة في الدرس.

**التحسين الفيزيائي (VLDB) — Oracle في الدرس ← PostgreSQL عندنا**

| تقنية الدرس (Oracle) | عندنا (PostgreSQL) | الأثر المقيس |
|---|---|---|
| `CREATE MATERIALIZED VIEW … ENABLE QUERY REWRITE` | 8 MViews فيها 39,894 صفاً بدل 2.4 مليون | **713 ms ← 0.43 ms** |
| `REFRESH COMPLETE / FAST / ON DEMAND` | `REFRESH MATERIALIZED VIEW [CONCURRENTLY]` = COMPLETE ON DEMAND، عبر `etl.refresh_marts()` (لا يوجد FAST في PostgreSQL) | — |
| **Query rewrite** التلقائي | ⚠️ لا يوجد في PostgreSQL. البديل: الموقع يقرأ الـ MViews **صراحةً**، والطبقة الدلالية تحوّل أسئلة الـ chatbot إلى الـ marts. هذا «rewrite» على مستوى التطبيق | — |
| `CREATE DIMENSION … CHILD OF` (metadata للهرميات) | ⚠️ لا يوجد. الهرميات موجودة في أعمدة الأبعاد وموصوفة في الطبقة الدلالية | — |
| `PARTITION BY RANGE` + **partition pruning** | `fact_viewing PARTITION BY RANGE (date_key)`، 44 قسماً شهرياً | **201 ms ← 4.9 ms** |
| `PARTITION BY LIST` / composite range-list | ⚠️ غير مستعمل (ممكن: قسم حسب المنطقة داخل كل شهر) | — |
| **B-tree index** (high cardinality) | على (geo_key, date_key) وغيرها | — |
| **Bitmap index** (low cardinality) | PostgreSQL لا يخزّن فهرس bitmap، لكنه يبني **Bitmap Index Scan / BitmapAnd** وقت التنفيذ من فهارس B-tree وBRIN (موثّق في `04_physical.sql`). وأضفنا **BRIN** (حوالي 1 MB مقابل 74 MB لـ B-tree) | — |
| **Bitmap join index** | لا يوجد. البديل: hash join مع أبعاد صغيرة + **partial index** (`WHERE error_key <> 0`) للسؤال المتكرر | partial index للأخطاء: 31 ms |
| FK `RELY DISABLE NOVALIDATE` (لا تحقق أثناء التحميل الكبير) | المفاتيح الأجنبية تُضاف **بعد** التحميل. ⚠️ ما زلنا نتحقق منها بالكامل؛ المقابل الدقيق في PostgreSQL هو `NOT VALID` | — |
| (خارج الدرس) cache التطبيق، connection pool، الخادم والقاعدة في نفس المدينة | `"use cache"` لساعة، Vercel وAiven في فرانكفورت | كل صفحة على الإنترنت في **0.4 – 1.2 ث** |

### TP1 — تجهيز المصدر وقياس الاستعلامات

| ما طلبه TP1 | كيف طبّقناه |
|---|---|
| مصدر OLTP منظّم من 13 جدولاً | 15 مصدراً CSV (CRM، فوترة، مشغّل، CDN، عمليات، كتالوج) |
| **توليد بيانات عشوائية كبيرة تحترم القيود** (PL/SQL + `DBMS_RANDOM`، ملايين الصفوف) | `warehouse/generator/generate.py` يولّد 3.88 مليون صف **واقعية** (رمضان، العيد، أعطال، أسعار صرف، أخطاء كتابة متعمّدة) بدل قيم عشوائية بحتة |
| **`SET TIMING ON` + `AUTOTRACE`**: الوقت وخطة التنفيذ وتفسيرها | **X-Ray**: يشغّل `EXPLAIN (ANALYZE, BUFFERS)` أمام اللجنة، ويعرض الوقت والكتل المقروءة والأقسام المفتوحة وعُقد الخطة |
| تفسير الخطة: Full scan، **Hash join**، **Hash group by** | خطة «من جدول الحقائق» في X-Ray تُظهر Parallel Seq Scan + Hash Join + Partial HashAggregate، وهي نفس عُقد الدرس (TABLE ACCESS FULL، HASH JOIN، HASH GROUP BY) |
| **View عادي مقابل Materialized view** («الـ view لا يخزّن شيئاً، يُدمج في الاستعلام؛ للتخزين الفعلي استعمل MView») | استعملنا MViews (تخزين فعلي) لأن الـ view العادي لا يسرّع شيئاً. ⚠️ اقتراح: سؤال X-Ray ثالث «view مقابل MView» يُظهر هذا أمام اللجنة |

### PW3 — Data mart + Materialized views + Query rewrite

| ما طلبه PW3 | كيف طبّقناه |
|---|---|
| Data mart بنجمة: DHospital، DPatient، DSpecialty، DTime + حقيقة Stay | نفس الفكرة بحجم أكبر: 5 حقائق و10 أبعاد |
| **«وضّح الـ grain قبل تحميل الحقائق»** | كل جدول حقائق بـ grain مكتوب في `02_dw_model.sql` |
| مفتاح DTime تسلسلي (`SEQUENCE`) | `date_key = YYYYMMDD` (قابل للقراءة ويرتّب زمنياً، ويسمح بالتقسيم حسب المدى) |
| R1 قبل وبعد MV حسب الولاية (VMW) | X-Ray سؤال «ساعات لكل بلد وشهر»: fact مقابل `mv_country_month` |
| **R2: مجاميع سنوية دون ذكر MV الشهري: هل يُستعمل؟** (roll-up من شهري إلى سنوي) | PostgreSQL لا يعيد الكتابة تلقائياً، فالجواب «لا». نحن نقوم بالـ roll-up صراحةً من الـ MV الشهري. ⚠️ اقتراح: سؤال X-Ray «مجموع سنوي من MV شهري مقابل من الحقائق» يجسّد PW3 |
| `CREATE DIMENSION` + `QUERY_REWRITE_INTEGRITY = TRUSTED` | غير موجود في PostgreSQL، والبديل: الطبقة الدلالية وكتالوج المقاييس (metadata صريحة يستعملها التطبيق) |
| **«امسح الـ buffers قبل كل قياس»** | X-Ray يعرض عدد الكتل (buffers) ليظهر أثر الذاكرة. ⚠️ لا نمسح الـ cache قبل القياس (يحتاج صلاحيات المسؤول) |

---

### ما ينقص مقارنة بالدروس — مرتّب حسب الأهمية للتقييم

| # | الإضافة | الدرس | الجهد |
|---|---|---|---|
| 1 | سؤال X-Ray: **مجموع سنوي من MV شهري (roll-up) مقابل الحقائق**، وهو تجربة PW3 | PW3، الفصل 3 | صغير |
| 2 | سؤال X-Ray: **view عادي مقابل MView**، وهو سؤال TP1 الرابع | TP1 | صغير |
| 3 | جدول metadata للهرميات `dw.dim_hierarchy` (المستوى والأب) يقابل `CREATE DIMENSION`، ويُعرض في Under the hood | PW3، الفصل 3 | صغير |
| 4 | ~~**تحميل تزايدي** لليوم الجديد فقط (`etl.run_incremental_load(date)`)~~ ✅ منفّذ (`08_incremental.sql` + pg_cron) | الفصل 2 | متوسط |
| 5 | **Junk dimension** لأعلام الدفع (status × is_renewal × attempt) | الفصل 3، Ex 3.2 | متوسط (يغيّر fact_payment) |
| 6 | المفاتيح الأجنبية بـ `NOT VALID` بعد التحميل (مقابل RELY NOVALIDATE) | الفصل 3، Ex 4.1 | صغير |
| 7 | List partitioning (مثال) | الفصل 3، Ex 4.4 | متوسط، أولوية منخفضة |

البنود 1 و2 و3 هي الأقوى لأن الأستاذ قال إن السرعة أساس التقييم: تحوّل تجارب TP1 وPW3 إلى عرض حي على بياناتنا.

---

## 4. التصميم الجديد

`docs/DESIGN_SYSTEM.md` يصف الشكل الجديد:
- **الألوان:** خلفية رمادية-خضراء فاتحة، وبطاقات بيضاء مستديرة، وقائمة جانبية بالأخضر الداكن، ولون مميز خردلي، مثل الصورة.
- **فُحصت كل الألوان:**
  - ألوان الرسوم مرّت كل اختبارات المقروئية وعمى الألوان.
  - تباين النصوص ≥ 4.5 : 1.
- **الحالة:** لم يُطبَّق بعد، ينتظر موافقتك.
