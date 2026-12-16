// طبقة الحملة: 14 فصلاً بمهام تُلعب في الواجهتين (إجراءات + أدوار باللمس هنا، ومهام ميدانية في العالم ثلاثي الأبعاد) مع حفظ التقدّم.
(function () {
  const KEY = 'bd_save', KC = 'bd_camp', KW = 'bd_world';
  // مفاتيح الإجراءات: a0 شورى، a1 تثبيت، a2 زاد، a3-a5 المسجد، a6-a9 التدريب، a10-a11 الخيل، a12 استطلاع، a13-a15 ما بعد الاشتباك
  // مفاتيح الأدوار: hold = ثبات الجندي، cav = التقاط الفارس، bld = زاد البنّاء
  // مراحل: 5 = ما بعد الاشتباك، 6 = الختام
  STAGES.push({ t: '٦. ما بعد الاشتباك', ap: 3, txt: '', cue: 'wind' }, { t: '٧. الختام', ap: 0, txt: '', cue: 'wind' });
  ACT[1].st = [0, 3];
  ACT.push(
    { n: 'أكرم الأسرى', d: 'لا إيذاء ولا إذلال: +10 معنويات، +6 انضباط', st: [5], f: () => { S.morale += 10; S.disc += 6; } },
    { n: 'داوِ الجرحى من الجانبين', d: '+8 معنويات، +8 انضباط', st: [5], f: () => { S.morale += 8; S.disc += 8; } },
    { n: 'اقسم الغنائم بالعدل', d: '+6 معنويات، +10 انضباط', st: [5], f: () => { S.morale += 6; S.disc += 10; } }
  );
  const CAMP = [
    { kid: 'كان المسلمون في مكة قلّة ويتعرّضون للأذى، لكنهم صبروا وتشاوروا وبقوا متّحدين. الصبر قوّة.', t: 'الفصل ١ — مكة: الصبر والثبات', stage: 0, ap: 6, txt: 'جماعة قليلة مستضعفة. لا ميدان ولا سلاح بعد؛ القوة هنا <em>الثبات والشورى</em>. اجمع الصفّ المعنوي أولاً.',
      tasks: [{ id: '1a', t: 'اعقد مجلسَي شورى', k: 'a0', n: 2 }, { id: '1b', t: 'ثبّت الصف مرتين', k: 'a1', n: 2 }, { id: '1c', t: 'اجمع الزاد مرة', k: 'a2', n: 1 }, { id: '1d', t: 'في دور «جندي»: اثبت في الصف 3 مرات', k: 'hold', n: 3 }, { id: '1e', t: 'اصطد 3 من الأرانب أو الغزلان بالقوس 🏹 (اختر القوس من الأدوات ثم صوّب واضغط «رمي»)', w: 'hunt', type: 'any', n: 3 }, { id: '1g', t: 'ادخل ساحة الكعبة في مكة 📍 (امشِ نحو السهم الأصفر)', w: 'visit', poi: 'makkah' }, { id: '1f', t: 'أصب طائراً محلّقاً بسهم 🏹', w: 'hunt', type: 'bird', n: 1 }] },
    { kid: 'خرج المسلمون من مكة إلى المدينة بحثاً عن الأمان، وحملوا الماء وتعاونوا في الطريق.', t: 'الفصل ٢ — الهجرة: طريق المدينة', stage: 0, ap: 2, txt: 'تُغادر الجماعة وتقطع الصحراء. اخرج إلى <em>الميدان</em> فاجمع الماء من مواضعه المتفرقة وامرّ بالواحة حتى تبلغ المدينة.',
      tasks: [{ id: '2a', t: 'اجمع 10 قِرَب ماء 💧 (اقترب من كل قربة)', w: 'collect', type: 'water', n: 10 }, { id: '2b', t: 'مرّ بواحة النخيل', w: 'visit', poi: 'oasis' }, { id: '2c', t: 'ادخل منطقة المسجد (المدينة)', w: 'visit', poi: 'mosque' }, { id: '2d', t: 'اصدّ 3 من قطّاع الطريق بالقوس 🏹 (يهاجمونك، فتحرّك واحتمِ)', w: 'shoot', n: 3, at: 'road' }] },
    { kid: 'المسجد أول ما بُني في المدينة: مكان للصلاة والتشاور وتوحيد القلوب، وبناه الناس بأيديهم من اللبن وجذوع النخل.', t: 'الفصل ٣ — المدينة: بناء المسجد', stage: 1, ap: 6, txt: 'يقوم المسجد مركزاً للوحدة والمشورة. اجمع الجذوع من الواحة وما حولها، وأمّن الزاد، ثم ابنِه على ثلاث مراحل.',
      tasks: [{ id: '3a', t: 'اقطع 6 نخلات بالفأس 🪓 لتأخذ جذوعها (اختر الفأس، اقترب من نخلة، واضغط «تفاعل» 3 مرات)', w: 'chop', n: 6 }, { id: '3x', t: 'في دور «بنّاء»: اجمع الزاد 3 مرات', k: 'bld', n: 3 }, { id: '3b', t: 'ابنِ أساس المسجد', k: 'a3', n: 1 }, { id: '3c', t: 'ابنِ الساحة ومجلس المشورة', k: 'a4', n: 1 }, { id: '3d', t: 'أتمّ المسجد', k: 'a5', n: 1 }] },
    { kid: 'تآخى المسلمون وتقاسموا الطعام والأمان، فصاروا أقوى معاً.', t: 'الفصل ٤ — تنظيم الجماعة والإمداد', stage: 1, ap: 5, txt: 'تقوم الجماعة على التآخي والإمداد. تشاوروا ثم زُر <em>آبار الماء</em> وانتشر في نقاط المراقبة.',
      tasks: [{ id: '4a', t: 'اعقد مجلسَي شورى', k: 'a0', n: 2 }, { id: '4b', t: 'اجمع الزاد مرتين', k: 'a2', n: 2 }, { id: '4c', t: 'زُر آبار الماء', w: 'visit', poi: 'wells' }, { id: '4d', t: 'زُر نقطة المراقبة الأولى', w: 'visit', poi: 'post1' }, { id: '4e', t: 'ابنِ 4 مقاطع من سور المدينة 🔨 (اختر المطرقة ثم اقترب من الأعمدة الذهبية)', w: 'build', n: 4 }, { id: '4f', t: 'أقنع 5 أشخاص بالانضمام للجيش 🤝 (اختر اليد ✋، اقترب من أحدهم واضغط تفاعل)', w: 'recruit', n: 5 }] },
    { kid: 'الجندي المنضبط يثبت في صفّه ويسمع الإشارة: القوة بالنظام لا بالعدد.', t: 'الفصل ٥ — الإعداد: التدريب', stage: 2, ap: 9, txt: 'درّب الوقفة وتماسك الدرع والرمح والتحمّل وفهم الإشارات؛ فالانضباط يصنع الصف قبل أن يصنعه العدد.',
      tasks: [{ id: '5a', t: 'تدريب الوقفة والثبات مرتين', k: 'a6', n: 2 }, { id: '5b', t: 'تدريب تماسك الدرع والرمح مرتين', k: 'a7', n: 2 }, { id: '5c', t: 'تدريب التحمّل مرتين', k: 'a8', n: 2 }, { id: '5d', t: 'تدريب الإشارات والطاعة مرتين', k: 'a9', n: 2 }, { id: '5e', t: 'في دور «جندي»: اثبت 3 مرات', k: 'hold', n: 3 }] },
    { kid: 'كانت الخيل قليلة عند المسلمين، فكان الرفق بالفرس واجباً.', t: 'الفصل ٦ — ترويض الخيل', stage: 2, ap: 4, txt: 'الخيل قليلة، فكل فرس ثمين. اذهب إلى <em>إسطبل الخيل</em> في الميدان، ثم اقترب بهدوء وروّض.',
      tasks: [{ id: '6a', t: 'زُر إسطبل الخيل', w: 'visit', poi: 'stable' }, { id: '6b', t: 'ترويض الفرس: اقتراب هادئ مرتين', k: 'a10', n: 2 }, { id: '6c', t: 'ترويض الفرس: ركض مشترك', k: 'a11', n: 1 }, { id: '6d', t: 'في دور «فارس»: التقط اللحظة 3 مرات', k: 'cav', n: 3 }, { id: '6e', t: 'اركب الفرس واقطع 300 متر في الميدان', w: 'ride', n: 300 }] },
    { kid: 'قبل أي لقاء يُعرف المكان: أين الماء؟ وأين المرتفع؟ العلم بالأرض نصف الاستعداد.', t: 'الفصل ٧ — الاستطلاع وقراءة الأرض', stage: 3, ap: 3, txt: 'استطلع الميدان لتعرف <em>المرتفع والوادي والبئر</em>؛ بلا استطلاع لا تُستغل الأرض في تصميم الصفوف.',
      tasks: [{ id: '7a', t: 'استطلع الميدان', k: 'a12', n: 1 }, { id: '7b', t: 'اصعد المرتفع في الميدان', w: 'visit', poi: 'high' }, { id: '7c', t: 'راقب معسكر الخصم', w: 'visit', poi: 'foe' }, { id: '7d', t: 'زُر نقطة المراقبة الثانية', w: 'visit', poi: 'post2' }, { id: '7e', t: 'اجمع 8 قِرَب ماء', w: 'collect', type: 'water', n: 8 }, { id: '7f', t: 'ارمِ 6 من طلائع المشركين بالقوس 🏹 (ينسحب كل واحد بعد ثلاث إصابات)', w: 'shoot', n: 6 }] },
    { kid: 'سار المسلمون إلى بدر قلّةً قليلة، يحملون الماء ويلتزمون النظام والصبر.', t: 'الفصل ٨ — الطريق إلى بدر: المسيرة', stage: 3, ap: 3, txt: 'تسير الجماعة في صفوف إلى بدر. مرّ بالمواضع وأمّن الماء، وتمسّك بالنظام في الطريق.',
      tasks: [{ id: '8a', t: 'اجمع 14 قِربة ماء للطريق', w: 'collect', type: 'water', n: 14 }, { id: '8b', t: 'مرّ بالمسجد', w: 'visit', poi: 'mosque' }, { id: '8c', t: 'مرّ بالآبار', w: 'visit', poi: 'wells' }, { id: '8d', t: 'ادخل ميدان بدر', w: 'visit', poi: 'field' }, { id: '8e', t: 'اجمع الزاد مرتين', k: 'a2', n: 2 }, { id: '8g', t: 'امتطِ الفرس واقطع 500 متر في المسيرة', w: 'ride', n: 500 }, { id: '8f', t: 'اصطد 4 من الغزلان أو الأرانب لزاد المسيرة', w: 'hunt', type: 'any', n: 4 }] },
    { kid: 'تُجهَّز الأمتعة والجذوع والزاد قبل اللقاء؛ الاستعداد جزء من التوكّل.', t: 'الفصل ٩ — القافلة والإمداد', stage: 3, ap: 3, txt: 'قبل اللقاء تُجهَّز القافلة: جذوع للنار والبناء، وزاد، وحرّاس في المواضع الثلاثة.',
      tasks: [{ id: '9a', t: 'اقطع 5 نخلات بالفأس 🪓 لجذوع القافلة', w: 'chop', n: 5 }, { id: '9b', t: 'زُر نقطة المراقبة الثالثة', w: 'visit', poi: 'post3' }, { id: '9c', t: 'في دور «بنّاء»: اجمع الزاد 3 مرات', k: 'bld', n: 3 }, { id: '9d', t: 'اجمع الزاد مرة', k: 'a2', n: 1 }, { id: '9e', t: 'أقنع 5 أشخاص آخرين 🤝 (اختر اليد ✋) ليصير المجموع 10', w: 'recruit', n: 5 }, { id: '9f', t: 'ارمِ 8 من المغيرين بالقوس 🏹', w: 'shoot', n: 8 }] },
    { kid: 'قبل بدر بات المسلمون يتشاورون ويستعدّون وتطمئن قلوبهم.', t: 'الفصل ١٠ — ليلة بدر: الشورى والثبات', stage: 3, ap: 7, txt: 'الليلة قبل اللقاء: <em>شورى وصبر وزاد</em>. من لم يستعدّ للصف الليلة لن يثبت فيه غداً.',
      tasks: [{ id: '10a', t: 'اعقد ثلاثة مجالس شورى', k: 'a0', n: 3 }, { id: '10b', t: 'ثبّت الصف مرتين', k: 'a1', n: 2 }, { id: '10c', t: 'اجمع الزاد مرتين', k: 'a2', n: 2 }, { id: '10d', t: 'في دور «جندي»: اثبت 3 مرات', k: 'hold', n: 3 }] },
    { kid: 'اختبار صغير لصفّك قبل اللقاء الكبير: أين ينكسر الخط؟', t: 'الفصل ١١ — الاشتباك الاستطلاعي', stage: 4, ap: 0, skirm: true, txt: 'قبل المعركة الكبرى: <em>اشتباك استطلاعي</em> خفيف يختبر صفّك. صمّم الخط وانظر أين ينكسر.',
      tasks: [{ id: '11a', t: 'اصمد في الاشتباك الاستطلاعي', k: 'battle', n: 1 }] },
    { kid: 'في بدر ثبت المسلمون في صفوفهم بالنظام والصبر مع قلّتهم.', t: 'الفصل ١٢ — بدر: تصميم الصفوف والاشتباك', stage: 4, ap: 0, badr: true, txt: 'ضع الوحدات: صفّ أمامي، رماة خلفه، أجنحة، احتياطي في العمق، وفارس على الجناح. ثم اترك الصف يختبرك <em>ثلاث موجات</em> تزداد شدّة.',
      tasks: [{ id: '12a', t: 'اصمد في الموجات الثلاث', k: 'battle', n: 1 }] },
    { kid: 'أمر الإسلام بإكرام الأسير وعلاج الجريح والعدل في القسمة، حتى مع الخصوم.', t: 'الفصل ١٣ — بعد الاشتباك: الأخلاق', stage: 5, ap: 3, txt: 'القوة بلا خُلق لا تُنصر. عامل الأسرى والجرحى بالإنصاف، فهذا ما يفصل الجماعة عن غيرها.',
      tasks: [{ id: '13a', t: 'أكرم الأسرى', k: 'a13', n: 1 }, { id: '13b', t: 'داوِ الجرحى من الجانبين', k: 'a14', n: 1 }, { id: '13c', t: 'اقسم الغنائم بالعدل', k: 'a15', n: 1 }] },
    { kid: 'عاد المسلمون إلى مكة بالعفو لا بالانتقام، فدخل الناس في الإسلام.', t: 'الفصل ١٤ — الختام: العودة بالعفو', stage: 6, ap: 0, txt: 'تمضي السنوات، وتعود الجماعة إلى حيث بدأت. شاهد المشهد الختامي.',
      tasks: [{ id: '14a', t: 'شاهد المشهد الختامي', k: 'fin', n: 1 }] }
  ];
  window.CAMP = CAMP;
  const BASE_P = [10, 16, 10], WAVE_F = [1, 1.18, 1.35], SKIRM_F = .75;
  const wp = () => { try { return JSON.parse(localStorage.getItem(KW) || '{}'); } catch (e) { return {}; } };
  const prog = () => { const w = wp(); return w.ch === S.camp ? (w.prog || {}) : {}; };
  const cnt = t => t.k ? (S.cnt[t.k] || 0) : ((prog()[t.id]) || 0);
  const done = t => t.w === 'visit' ? cnt(t) >= 1 : cnt(t) >= t.n;
  function publish() {
    try { localStorage.setItem('bd_chapters', JSON.stringify(CAMP.map(x => x.t)));
      localStorage.setItem(KC, JSON.stringify({ ch: S.camp, kid: CAMP[S.camp].kid, tasks: CAMP[S.camp].tasks.filter(t => t.w) }));
      if (wp().ch !== S.camp) localStorage.setItem(KW, JSON.stringify({ ch: S.camp, prog: {} }));
    } catch (e) { }
  }
  let had = false;
  try { const j = JSON.parse(localStorage.getItem(KEY) || 'null'); if (j && j.S) { Object.assign(S, j.S); had = true; } } catch (e) { }
  if (had && S.camp >= CAMP.length) S.camp = 0; // حفظ قديم بعدد فصول مختلف
  S.camp = S.camp || 0; S.cnt = S.cnt || {}; S.wave = S.wave || 1; S.stage = CAMP[S.camp].stage; S.bs = S.bs || 0; S.bc = S.bc || 0;
  if (!had) S.ap = CAMP[S.camp].ap;
  ACT.forEach((a, i) => { const f = a.f; a.f = () => { f(); S.cnt = S.cnt || {}; S.cnt['a' + i] = (S.cnt['a' + i] || 0) + 1; }; });
  const card = document.createElement('div'); card.className = 'card'; card.id = 'campCard';
  const aside = document.querySelector('aside'); aside.insertBefore(card, aside.children[1]);
  const isLast = () => S.camp >= CAMP.length - 1;
  const maxWave = () => CAMP[S.camp].skirm ? 1 : 3;
  function setWave() { const c = CAMP[S.camp], f = c.skirm ? SKIRM_F : WAVE_F[(S.wave || 1) - 1] || 1.45; for (let i = 0; i < 3; i++) LANES[i].p = BASE_P[i] * f; }
  function panel() {
    const c = CAMP[S.camp], all = c.tasks.every(done), needWorld = c.tasks.some(t => t.w && !done(t));
    let h = '<h3>مهام الفصل ' + (S.camp + 1) + ' من ' + CAMP.length + '</h3>';
    h += c.tasks.map(t => '<div class="note" style="color:' + (done(t) ? '#7fd49a' : '#f3e8d0') + '">' + (done(t) ? '✓ ' : '○ ') + t.t + (t.n > 1 ? ' (' + Math.min(cnt(t), t.n) + '/' + t.n + ')' : '') + (t.w ? ' 🏜️' : '') + '</div>').join('');
    if (c.stage === 4) h += '<div class="note" style="color:#ffd98a">الموجة ' + S.wave + ' من ' + maxWave() + '</div>';
    if (needWorld) h += '<div style="margin-top:6px"><a href="world.html" target="_blank"><button class="pri">🏜️ اذهب إلى الميدان لإكمال المهام</button></a></div>';
    if (isLast()) {
      if (!all) h += '<div style="margin-top:6px"><button class="pri" id="finBtn">🎬 المشهد الختامي: دخول مكة</button></div>';
      else h += '<div class="note" style="color:#ffd98a;margin-top:8px;font-size:14px">🌟 تمّت الرحلة.<br>المعنويات ' + Math.round(S.morale) + ' · الانضباط ' + Math.round(S.disc) + ' · المسجد ' + S.mosque + '/3<br><button id="againBtn" class="pri">ابدأ رحلة جديدة</button></div>';
    } else if (all && c.stage !== 4) h += '<div class="note" style="color:#7fd49a;margin-top:6px">اكتملت المهام، اضغط «أنهِ الفصل».</div>';
    if (!isLast()) h += '<div style="margin-top:8px"><button id="skipBtn">⏭ تخطّي إلى المرحلة التالية</button></div>';
    card.innerHTML = h;
    const nb = document.getElementById('nextBtn'); nb.textContent = all ? 'أنهِ الفصل ◂' : 'أكمل المهام أولاً'; nb.style.opacity = all ? 1 : .5;
    if (isLast()) nb.style.display = 'none';
  }
  const r0 = window.render;
  window.render = function () {
    if (S.camp === undefined) { S.camp = 0; S.cnt = {}; S.wave = 1; S.bs = 0; S.bc = 0; S.stage = CAMP[0].stage; S.ap = CAMP[0].ap; }
    // عدّاد نجاحات الأدوار (يُلتقط من تغيّر القيم الأصلية)
    const ps = S.snap || { s: S.rb.s, c: S.rb.c, u: S.rb.u };
    if (S.rb.s > ps.s) S.cnt.hold = (S.cnt.hold || 0) + S.rb.s - ps.s;
    if (S.rb.c > ps.c) S.cnt.cav = (S.cnt.cav || 0) + S.rb.c - ps.c;
    if (S.rb.u > ps.u) S.cnt.bld = (S.cnt.bld || 0) + S.rb.u - ps.u;
    S.snap = { s: S.rb.s, c: S.rb.c, u: S.rb.u };
    setWave(); r0();
    const c = CAMP[S.camp];
    document.getElementById('steps').innerHTML = CAMP.map((x, i) => '<span class="step ' + (i === S.camp ? 'on' : i < S.camp ? 'done' : '') + '" data-ch="' + i + '" title="' + x.t + '" style="cursor:pointer">' + (i + 1) + '</span>').join('');
    document.getElementById('stTitle').textContent = c.t; document.getElementById('stTxt').innerHTML = c.txt + (c.kid ? '<br><small style="color:#ffd98a">🧒 ' + c.kid + '</small>' : '');
    panel(); try { localStorage.setItem(KEY, JSON.stringify({ S })); } catch (e) { }
  };
  function advance(force) {
    const c = CAMP[S.camp];
    if (!force && !c.tasks.every(done)) { log('أكمل مهام الفصل أولاً.'); return; }
    if (isLast()) return;
    { const w = wp(); if (w.ch === S.camp) c.tasks.filter(t => t.w === 'hunt').forEach(t => { S.supply += 3 * Math.min(t.n, (w.prog || {})[t.id] || 0); }); }
    S.bs += S.rb.s; S.bc += S.rb.c;
    S.camp++; const n = CAMP[S.camp]; S.stage = n.stage; S.ap = n.ap; S.cnt = {}; S.wave = 1; S.rb.u = 0; S.rb.s = 0; S.rb.c = 0;
    if (n.stage === 4) { S.rb.s = Math.min(3, S.bs); S.rb.c = Math.min(3, S.bc); } // مكاسب الأدوار تدخل الاشتباك
    S.snap = { s: S.rb.s, c: S.rb.c, u: S.rb.u };
    log('بدأ: ' + n.t); publish();
    if (S.camp === 2 && window.playCine) window.playCine('video/village.mp4', 'المدينة: قرية الطين والحجر عند الغروب');
    if (n.badr && window.playCine) window.playCine(['video/badr.mp4', 'video/badr_b.mp4'], 'بدر: وادي الآبار عند الفجر');
    cue(STAGES[S.stage].cue, true); document.getElementById('result').style.display = 'none'; render();
    if (isLast() && window.finale) setTimeout(() => window.finale(), 1200); // auto-finale
  }
  function gotoChapter(i) {
    if (i < 0 || i >= CAMP.length || i === S.camp) return;
    const n = CAMP[i]; S.camp = i; S.stage = n.stage; S.ap = n.ap; S.cnt = {}; S.wave = 1; S.rb.u = 0; S.rb.s = 0; S.rb.c = 0; S.snap = { s: 0, c: 0, u: 0 };
    if (n.stage === 4) { S.rb.s = Math.min(3, S.bs); S.rb.c = Math.min(3, S.bc); S.snap = { s: S.rb.s, c: S.rb.c, u: S.rb.u }; }
    log('انتقلتَ إلى: ' + n.t); publish(); document.getElementById('result').style.display = 'none'; render();
  }
  window.gotoChapter = gotoChapter;
  document.addEventListener('click', e => {
    const p = e.target.closest && e.target.closest('#steps .step'); if (!p) return; const i = +p.dataset.ch; if (i === S.camp) return;
    if (p.dataset.sure === '1') { gotoChapter(i); return; }
    document.querySelectorAll('#steps .step').forEach(x => { x.dataset.sure = ''; }); p.dataset.sure = '1'; const old = p.textContent; p.textContent = '؟'; p.title = 'اضغط مرة أخرى للانتقال إلى: ' + CAMP[i].t; log('اضغط الرقم مرة أخرى للانتقال إلى: ' + CAMP[i].t);
    setTimeout(() => { p.dataset.sure = ''; p.textContent = old; }, 3000);
  });
  document.getElementById('nextBtn').onclick = () => advance();
  document.getElementById('resetBtn').onclick = () => { try { [KEY, KW, KC].forEach(k => localStorage.removeItem(k)); } catch (e) { } init(); S.camp = 0; S.cnt = {}; S.wave = 1; S.bs = 0; S.bc = 0; S.snap = null; S.stage = 0; S.ap = CAMP[0].ap; publish(); render(); };
  // موجات الاشتباك
  const sim0 = window.simulate;
  window.simulate = function () { const R = sim0(); const held = R.L.filter(l => l.holds).length; window.__win = held >= 2 && R.L[1].holds; return R; };
  const run0 = window.run;
  window.run = function () {
    run0();
    setTimeout(() => {
      const box = document.getElementById('result'); if (!box || S.stage !== 4) return;
      box.querySelectorAll('button[onclick="finale()"]').forEach(b => b.parentElement.remove());
      const d = document.createElement('div'); d.style.marginTop = '8px';
      if (window.__win) {
        if (S.wave < maxWave()) d.innerHTML = '<b style="color:#7fd49a">ثبتّ في الموجة ' + S.wave + ' من ' + maxWave() + '.</b> <button class="pri" id="waveNext">الموجة التالية ◂</button>';
        else d.innerHTML = '<b style="color:#7fd49a">ثبتّ في ' + (maxWave() === 1 ? 'الاشتباك' : 'الموجات الثلاث') + '.</b> <button class="pri" id="waveEnd">أنهِ الاشتباك ◂</button>';
      } else d.innerHTML = '<b style="color:#d1634f">انكسر الخط في الموجة ' + S.wave + '.</b> عدّل الصفوف ثم <button class="pri" id="waveRetry">أعد المحاولة</button>';
      box.appendChild(d);
    }, 3700);
  };
  document.getElementById('runBtn').onclick = () => { if (S.stage !== 4) return; if (!Object.keys(S.grid).length) { log('الصف فارغ.'); return; } run(); };
  document.addEventListener('click', e => {
    const id = e.target.id; if (!id) return;
    if (id === 'waveNext') { S.wave++; S.morale -= 4; log('الموجة ' + S.wave + ': العدو أشدّ، فأعد ضبط الصفوف.'); document.getElementById('result').style.display = 'none'; render(); }
    else if (id === 'waveRetry') { S.morale -= 3; log('أعدتَ الترتيب وحاولتَ مجدداً.'); document.getElementById('result').style.display = 'none'; render(); }
    else if (id === 'waveEnd') { S.cnt.battle = 1; advance(); }
    else if (id === 'finBtn') { S.cnt.fin = 1; render(); (window.finale || (() => { }))(); }
    else if (id === 'againBtn') document.getElementById('resetBtn').click();
  });
  window.addEventListener('storage', e => { if (e.key === KW) render(); });
  window.addEventListener('focus', () => render());
  // زر الخروج وتخطّي المرحلة
  const hdr = document.querySelector('header'), q = document.createElement('button'); q.id = 'quitBtn'; q.textContent = '✕ خروج'; q.style.cssText = 'position:absolute;left:14px;top:14px;'; hdr.style.position = 'relative'; hdr.appendChild(q);
  q.onclick = () => { if (window.AndroidBridge) window.AndroidBridge.exit(); else { try { window.close(); } catch (e) { } alert('أغلق هذه الصفحة. تقدّمك محفوظ.'); } };
  document.addEventListener('click', e => { if (e.target.id !== 'skipBtn') return; const b = e.target; if (b.dataset.sure) { advance(true); } else { b.dataset.sure = 1; b.textContent = 'اضغط مرة أخرى للتأكيد'; setTimeout(() => { b.dataset.sure = ''; b.textContent = '⏭ تخطّي إلى المرحلة التالية'; }, 3000); } });
  try { const cmd = JSON.parse(localStorage.getItem('bd_cmd') || 'null'); if (cmd && cmd.cmd === 'next') { localStorage.removeItem('bd_cmd'); advance(true); } else if (cmd && cmd.cmd === 'goto') { localStorage.removeItem('bd_cmd'); gotoChapter(+cmd.ch); } } catch (e) { }
  publish(); render();
})();
