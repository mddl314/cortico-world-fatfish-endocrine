function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function button(text, run, signal) {
  const node = element('button', text, 'btn');
  node.type = 'button';
  node.addEventListener('click', run, { signal });
  return node;
}

function select(items, label) {
  const node = element('select');
  node.setAttribute('aria-label', label);
  node.replaceChildren(...items.map(({ id, name }) => {
    const option = element('option', name);
    option.value = id;
    return option;
  }));
  return node;
}

function number(value, min, max, label) {
  const field = element('input');
  field.type = 'number';
  field.value = value;
  field.min = min;
  field.max = max;
  field.setAttribute('aria-label', label);
  return field;
}

function details(title, body) {
  const node = element('details');
  node.append(element('summary', title), element('p', body));
  return node;
}

function section(title, ...children) {
  const node = element('section');
  node.append(element('h3', title), ...children);
  return node;
}

function draw(canvas, values, color) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.beginPath();
  values.forEach((value, i) => {
    const x = 3 + (canvas.width - 6) * i / (values.length - 1);
    const y = 3 + (canvas.height - 6) * (1 - value / 100);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function mount({ root, invoke, signal }) {
  const app = element('div', '', 'fatfish-endocrine');
  const status = element('p', '', 'ffe-status');
  status.setAttribute('role', 'status');
  const body = element('div');
  const controls = element('fieldset');
  controls.setAttribute('aria-label', '内分泌模拟操作');
  controls.append(body);
  app.append(element('p', '角色模拟 · 0–100 为虚构刻度'), status, controls);
  root.append(app);

  let initialized = false;
  let busy = false;
  let disposed = false;
  let timer;
  let update = () => {};

  async function refresh(action) {
    if (busy || signal.aborted || disposed) return;
    busy = true;
    if (action) controls.disabled = true;
    try {
      const state = action ? await invoke('action', [action]) : await invoke('state');
      if (signal.aborted || disposed) return;
      if (!initialized) {
        build(state);
        initialized = true;
      }
      update(state);
      status.textContent = '';
    } catch (error) {
      if (!signal.aborted && !disposed) status.textContent = error.message;
    } finally {
      busy = false;
      controls.disabled = false;
    }
  }

  const apply = (action, args = {}) => void refresh({ action, ...args });
  const action = (text, run) => button(text, run, signal);
  function formAction(text, run, ...fields) {
    const form = element('form', '', 'ffe-controls');
    const submit = element('button', text, 'btn');
    submit.type = 'submit';
    form.append(...fields, submit);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      run();
    }, { signal });
    return form;
  }

  function build(state) {
    const cycle = element('p');
    const phases = element('ol', '', 'ffe-controls ffe-phases');
    const phaseNodes = state.cycle.phases.map(({ id, label }) => {
      const node = element('li', label);
      phases.append(node);
      return { id, node };
    });
    const day = number(1, 1, state.cycle.length, '周期天数');
    const cycleControls = element('div', '', 'ffe-controls');
    cycleControls.append(
      action('推进一天', () => apply('cycleAdvance')),
      action('回到第 1 天', () => apply('cycleReset')),
      formAction('跳到指定日', () => apply('cycleSet', { day: day.valueAsNumber }), day),
    );
    const advance = cycleControls.firstChild;

    const scenarios = element('div', '', 'ffe-controls');
    for (const { id, label } of state.scenarios) scenarios.append(action(label, () => apply('scenario', { name: id })));
    const hormones = element('div', '', 'ffe-grid');
    const hormoneRows = new Map(state.items.map(({ id, name, organ, intro, color }) => {
      const node = details(name, intro);
      const meter = element('meter');
      meter.min = 0;
      meter.max = 100;
      meter.setAttribute('aria-label', name);
      const current = element('span');
      const curve = element('canvas');
      curve.width = 210;
      curve.height = 42;
      curve.setAttribute('role', 'img');
      curve.setAttribute('aria-label', `${name}未来 24 小时趋势`);
      node.append(element('p', organ), meter, current, curve);
      node.addEventListener('toggle', () => {
        if (node.open && curve.values) draw(curve, curve.values, color);
      }, { signal });
      hormones.append(node);
      return [id, { title: node.firstChild, meter, current, curve }];
    }));

    const diseaseGrid = element('div', '', 'ffe-grid');
    const diseaseRows = new Map(state.diseases.map(({ slug, name, intro, reliefs }) => {
      const node = details(name, intro);
      const symptoms = element('p');
      const buttons = element('div', '', 'ffe-controls');
      const trigger = action('模拟发作', () => apply('trigger', { disease: slug }));
      const cure = action('恢复', () => apply('cure', { disease: slug }));
      const reliefButtons = reliefs.map(({ id, label }) => action(label, () => apply('relief', { disease: slug, relief: id })));
      buttons.append(trigger, ...reliefButtons, cure);
      node.append(symptoms, buttons);
      diseaseGrid.append(node);
      return [slug, { title: node.firstChild, symptoms, trigger, cure, reliefButtons }];
    }));

    const hormone = select(state.items, '激素');
    const delta = number(20, -60, 60, '注射模拟强度');
    const drug = select(state.drugs, '虚构处理用药');
    const drugIntro = element('p', state.drugs[0]?.intro);
    drug.addEventListener('change', () => {
      drugIntro.textContent = state.drugs.find(({ id }) => id === drug.value)?.intro ?? '';
    }, { signal });

    const moodNow = element('p');
    const mood = select([
      { id: 'calm', name: '平静' }, { id: 'happy', name: '开心' }, { id: 'excited', name: '兴奋' },
      { id: 'anxious', name: '焦虑' }, { id: 'angry', name: '生气' }, { id: 'sad', name: '低落' },
      { id: 'tired', name: '疲惫' }, { id: 'close', name: '亲密' },
    ], '模拟心情');
    const intensity = number(50, 0, 100, '心情强度');
    const mentalNow = element('p');
    const mental = select(state.mentalStates.map(({ id, label }) => ({ id, name: label })), '模拟精神状态');
    const load = number(0, 0, 100, '累积负荷');

    const prompt = details('查看语气预览', '');
    const preview = element('pre');
    prompt.lastChild.replaceWith(preview);
    body.replaceChildren(
      section('月经周期', cycle, phases, cycleControls),
      section('激素与多巴胺', scenarios, hormones),
      section('疾病模拟', diseaseGrid),
      section('模拟处理',
        formAction('模拟注射', () => apply('inject', { hormone: hormone.value, delta: delta.valueAsNumber }), hormone, delta),
        formAction('模拟服用', () => apply('drug', { drug: drug.value }), drug), drugIntro),
      section('心情与精神状态', moodNow,
        formAction('设置心情', () => apply('mood', { mood: mood.value, label: mood.selectedOptions[0].textContent, intensity: intensity.valueAsNumber }), mood, intensity),
        mentalNow,
        formAction('设置精神状态', () => apply('mental', { state: mental.value, load: load.valueAsNumber }), mental, load),
        action('清除精神状态', () => apply('mentalClear'))),
      prompt,
    );

    update = (current) => {
      cycle.textContent = `第 ${current.cycle.day} / ${current.cycle.length} 天 · ${current.cycle.phaseLabel}`;
      advance.disabled = current.cycle.day >= current.cycle.length;
      for (const { id, node } of phaseNodes) {
        if (id === current.cycle.phase) node.setAttribute('aria-current', 'step');
        else node.removeAttribute('aria-current');
      }
      for (const { id, name, value, curve, color } of current.items) {
        const row = hormoneRows.get(id);
        row.title.textContent = `${name} · ${value}`;
        row.meter.value = value;
        row.current.textContent = ` ${value} / 100`;
        row.curve.values = curve;
        if (row.title.parentElement.open) draw(row.curve, curve, color);
      }
      for (const disease of current.diseases) {
        const row = diseaseRows.get(disease.slug);
        row.title.textContent = `${disease.name} · ${disease.curing ? '恢复中' : disease.active ? disease.severity : '未发作'}`;
        row.symptoms.textContent = disease.active ? disease.bodyText : '';
        row.trigger.disabled = disease.active && !disease.curing;
        row.cure.disabled = !disease.active || disease.curing;
        for (const control of row.reliefButtons) control.disabled = !disease.active;
      }
      moodNow.textContent = `${current.mood.label} · 强度 ${current.mood.intensity}`;
      mentalNow.textContent = `${current.mental.label || '平稳'} · 负荷 ${current.mental.load}`;
      prompt.firstChild.textContent = `查看语气预览 · 注入${current.injectPrompt ? '开启' : '关闭'}`;
      preview.textContent = current.preview;
    };
  }

  void refresh();
  timer = setInterval(refresh, 3000);
  const dispose = () => {
    disposed = true;
    clearInterval(timer);
  };
  signal.addEventListener('abort', dispose, { once: true });
  return { dispose };
}

export default { panels: { simulation: { mount } } };
