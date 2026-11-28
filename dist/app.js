import {icon} from './icons.js';
import {findMarkers, readSevenSegment} from './vision.js';
import {initInstruments, instrumentRoutes} from './instruments.js';
import {initLookup} from './lookup.js';

const get = id => document.getElementById(id);
const feed = get('feed');
const video = get('video');
const photo = get('uploaded');
const context = document.createElement('canvas').getContext('2d', {willReadFrequently:true});
const SpeechInput = window.SpeechRecognition || window.webkitSpeechRecognition;
const labels = {...instrumentRoutes, lookup:'Scan instrument', overview:'Overview', workspace:'Experiment workspace', manual:'Lab manual', observations:'Observation sheet'};
const parts = [
  ['led','Red LED','5 mm indicator diode','Magenta marker'],
  ['resistor','Series resistor','330 Ω current limiter','Lime-green marker'],
  ['wire','Ground jumper','Cathode to negative rail','Blue tip marker']
];

let mode = 'demo', source = null, stream = null, cameraRequest = 0;
let annotations = true, demoFixed = false, scanned = true, markers = {}, target = null, meter = '';
let cameraMessage = '', meterMessage = '', selection = null, start = null, end = null;
let voice = false, listening = false, liveReadingSource = '';
let records = [];
try {
  const stored = JSON.parse(localStorage.getItem('lablens-observations-v1') || '[]');
  if (Array.isArray(stored)) records = stored.filter(r => r && typeof r.date === 'string');
} catch {}
let storageAvailable = true;

function speak(text) {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-IN';
  speechSynthesis.speak(utterance);
}

function jumperState() {
  if (!markers.wire) return 'missing';
  if (!target) return 'target';
  const distance = Math.hypot((markers.wire.x - target.x) / .018, (markers.wire.y - target.y) / .023);
  return distance <= 1 ? 'match' : 'offset';
}

function result() {
  if (mode === 'demo') {
    if (!scanned) return ['neutral','Ready to scan','The demo jumper has been repositioned. Scan to check the updated setup.'];
    if (demoFixed) return ['good','All demo checks passed','The simulated ground jumper now reaches the negative rail.'];
    return ['warn','Suspected wiring issue','The ground jumper ends in a terminal row. Move its free end to the negative rail, then scan again.'];
  }
  if (!scanned) return ['neutral','Ready to scan','Mark the components, set the intended hole as the target and scan your frame.'];
  if (jumperState() === 'missing') return ['neutral','Jumper marker not found','Use a bright blue tip marker and remove other blue objects from the frame. Scan again with even lighting.'];
  if (jumperState() === 'target') return ['neutral','Set the jumper target','Choose Set target, then tap the intended hole on the negative rail.'];
  if (jumperState() === 'offset') return ['warn','Jumper tip is off target','The blue marker is away from the selected hole. Check whether the jumper is seated in the intended rail.'];
  return ['good','Jumper tip aligns with target','The blue marker is near the selected hole. Confirm the actual connection and LED polarity before powering the circuit.'];
}

function partStatus(key) {
  if (!scanned) return ['','Pending'];
  if (mode === 'demo') return key === 'wire' && !demoFixed ? ['warn','Check wiring'] : ['good','Detected'];
  if (!markers[key]) return ['','Not found'];
  if (key !== 'wire') return ['good','Marker found'];
  const state = jumperState();
  if (state === 'target') return ['','Set target'];
  return state === 'match' ? ['good','Aligned'] : ['warn','Off target'];
}

function drawAnalysis() {
  const [kind,title,body] = result();
  const finding = get('finding');
  finding.className = 'finding '+kind;
  finding.innerHTML = icon({warn:'warn', good:'check', neutral:'info'}[kind])+'<div><h3>'+title+'</h3><p>'+body+'</p></div>';
  let count = 0;
  get('checklist').innerHTML = parts.map(([key,name,description,marker]) => {
    const [status,caption] = partStatus(key);
    if (status === 'good') count++;
    return '<div class="check-row"><span class="component-icon">'+icon(key)+'</span><div><strong>'+name+'</strong><small>'+
      (mode === 'demo' ? description : marker)+'</small></div><span class="status '+status+'">'+caption+'</span></div>';
  }).join('');
  get('check-count').textContent = scanned ? count+' of 3 '+(mode === 'demo' ? 'passed' : 'confirmed') : 'Awaiting scan';
}

function reading() {
  if (mode === 'live') return meter;
  return scanned ? (demoFixed ? '1.96' : '0.00') : '';
}

function drawMeasurement() {
  get('reading').textContent = reading() || '—';
  get('measurement-subtitle').textContent = mode === 'demo' ? 'Digital multimeter · Sample reading' : 'Digital multimeter · Live session';
  get('reading-note').textContent = mode === 'demo'
    ? (scanned ? (demoFixed ? 'Simulated reading after correction' : 'Sample circuit with the jumper misplaced') : 'Scan the corrected demo to get a reading')
    : (liveReadingSource || 'Read the display or enter a value');
  get('log-count').textContent = records.length;
  get('meter-status').textContent = meterMessage || 'Choose Read display and drag a tight box around the digits in Circuit view.';
  get('add-note').disabled = !scanned && !reading();
}

function frameBounds() {
  const element = source === 'camera' ? video : (source === 'photo' ? photo : get('sample'));
  const w = element.videoWidth || element.naturalWidth;
  const h = element.videoHeight || element.naturalHeight;
  const viewW = feed.clientWidth, viewH = feed.clientHeight;
  if (!w || !h || !viewW || !viewH) return null;
  const scale = Math.min(viewW / w, viewH / h);
  return {element,w,h,x:(viewW - w * scale) / 2,y:(viewH - h * scale) / 2,width:w * scale,height:h * scale};
}

function drawOverlay() {
  const overlay = get('overlay');
  overlay.replaceChildren();
  const frame = frameBounds();
  if (!frame) return;
  function place(className, x, y, w, h, label) {
    const node = document.createElement('div');
    node.className = className;
    node.style.left = (frame.x + x * frame.width)+'px';
    node.style.top = (frame.y + y * frame.height)+'px';
    if (w) node.style.width = w * frame.width+'px';
    if (h) node.style.height = h * frame.height+'px';
    if (label) {
      const span = document.createElement('span');
      span.textContent = label;
      node.append(span);
    }
    overlay.append(node);
  }
  if (annotations && mode === 'demo' && scanned) {
    place('zone',.398,.514,.098,.117,'330 Ω resistor');
    place('zone',.534,.452,.045,.122,'LED');
    place(demoFixed ? 'zone' : 'zone warn',.588,.513,.109,demoFixed ? .266 : .182,demoFixed ? 'Rail aligned' : 'Ground jumper');
  }
  if (annotations && mode === 'live' && scanned) {
    parts.forEach(([key,name]) => {
      const p = markers[key];
      if (p) place(key === 'wire' && jumperState() === 'offset' ? 'zone warn' : 'zone', Math.max(0,p.x-.025), Math.max(.08,p.y-.04), .05, .08, name);
    });
  }
  if (mode === 'live' && target && (annotations || selection === 'target')) place('zone-point',target.x,target.y);
  if (selection === 'meter' && start && end) {
    place('crop',Math.min(start.x,end.x),Math.min(start.y,end.y),Math.abs(end.x-start.x),Math.abs(end.y-start.y));
  }
}

function drawControls() {
  const demo = mode === 'demo';
  const active = demo || !!source;
  get('sample').hidden = !demo;
  get('sample').src = demoFixed ? 'breadboard-fixed.webp' : 'breadboard.webp';
  video.hidden = source !== 'camera';
  photo.hidden = source !== 'photo';
  get('empty').hidden = active;
  get('select-demo').classList.toggle('selected',demo);
  get('select-live').classList.toggle('selected',!demo);
  get('select-demo').setAttribute('aria-pressed', String(demo));
  get('select-live').setAttribute('aria-pressed', String(!demo));
  get('feed-badge').innerHTML = '<i></i> '+(demo ? 'DEMO FEED' : (source === 'camera' ? 'LIVE CAMERA' : (source === 'photo' ? 'PHOTO INPUT' : 'CAMERA OFF')));
  get('feed-caption').textContent = demo ? 'Sample breadboard setup' : (source === 'photo' ? 'Uploaded breadboard photo' : 'Marker-assisted breadboard inspection');
  get('check-subtitle').textContent = demo ? 'Comparison with the lab guide' : 'Marker positions compared with your target';
  get('feed-tag').hidden = !active;
  get('upload').hidden = demo;
  get('fix').hidden = !demo;
  get('fix').innerHTML = icon('wrench') + (demoFixed ? ' Reset mistake' : ' Simulate fix');
  get('target').hidden = demo || !active;
  get('target').setAttribute('aria-pressed', String(selection === 'target'));
  get('annotations').setAttribute('aria-pressed',String(annotations));
  get('annotations').querySelector('span').textContent = annotations ? 'Overlays on' : 'Overlays off';
  get('run').disabled = !active;
  get('meter-form').hidden = demo;
  get('meter-scan').disabled = !active;
  get('feed-help').hidden = demo || !cameraMessage;
  get('feed-help').textContent = cameraMessage;
  feed.classList.toggle('selecting',!!selection);
}

function render() {
  drawControls();
  drawAnalysis();
  drawMeasurement();
  drawOverlay();
}

function stopCamera() {
  cameraRequest++;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
}

function resetFrame() {
  source = null;
  markers = {};
  target = null;
  scanned = false;
  selection = start = end = null;
}

async function startCamera() {
  stopCamera();
  resetFrame();
  const request = cameraRequest;
  cameraMessage = 'Waiting for camera access.';
  get('retry-camera').disabled = true;
  render();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
    const incoming = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280}},audio:false});
    if (mode !== 'live' || cameraRequest !== request) {
      incoming.getTracks().forEach(track => track.stop());
      return;
    }
    stream = incoming;
    video.srcObject = stream;
    await video.play();
    if (mode !== 'live' || cameraRequest !== request) return;
    source = 'camera';
    cameraMessage = 'Keep the camera fixed overhead. Set a target, then scan your markers.';
  } catch {
    if (mode !== 'live' || cameraRequest !== request) return;
    stopCamera();
    cameraMessage = 'Camera unavailable. Allow access or use Upload photo.';
  } finally {
    get('retry-camera').disabled = false;
    render();
  }
}

function changeMode(next) {
  if (next === mode) return;
  stopCamera();
  mode = next;
  resetFrame();
  scanned = mode === 'demo';
  meter = '';
  liveReadingSource = meterMessage = '';
  get('meter-value').value = '';
  render();
  if (mode === 'live') startCamera();
}

function pixels(frame, box, maxWidth) {
  const canvas = context.canvas;
  const width = Math.max(1, Math.round(frame.w * box.w));
  const height = Math.max(1, Math.round(frame.h * box.h));
  canvas.width = Math.min(maxWidth,width);
  canvas.height = Math.max(1,Math.round(height * canvas.width / width));
  context.drawImage(frame.element, box.x * frame.w, box.y * frame.h, width, height, 0, 0, canvas.width, canvas.height);
  return context.getImageData(0,0,canvas.width,canvas.height);
}

function scan() {
  if (mode === 'live') {
    const frame = frameBounds();
    if (!source || !frame) return;
    try {
      markers = findMarkers(pixels(frame,{x:0,y:0,w:1,h:1},640));
    } catch {
      cameraMessage = 'The frame could not be read. Try another photo or wait for the camera to load.';
      render();
      return;
    }
  }
  scanned = true;
  render();
  if (voice) speak(result()[2]);
}

function point(event, clamp = false) {
  const frame = frameBounds();
  if (!frame) return null;
  const rect = feed.getBoundingClientRect();
  const x = (event.clientX - rect.left - frame.x) / frame.width;
  const y = (event.clientY - rect.top - frame.y) / frame.height;
  if (!clamp && (x < 0 || y < 0 || x > 1 || y > 1)) return null;
  return {x:Math.min(1,Math.max(0,x)),y:Math.min(1,Math.max(0,y))};
}

function selectMeter() {
  if (mode !== 'live' || !source) return;
  selection = 'meter';
  start = end = null;
  cameraMessage = 'Drag a tight box around the meter digits. Keep the display level and exclude unit labels.';
  render();
  feed.scrollIntoView({block:'nearest'});
}

async function scanMeter(box, frame) {
  if (!frame || box.w < .015 || box.h < .015) {
    meterMessage = 'Select a larger box around the complete reading.';
    drawMeasurement();
    return;
  }
  const request = cameraRequest;
  let detected = null;
  try {
    const image = pixels(frame, box, 720);
    if (window.TextDetector) {
      try {
        const results = await new TextDetector().detect(context.canvas);
        const text = results.map(r=>r.rawValue).join('').replace(/\s/g,'');
        if (/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) detected = text;
      } catch {}
    }
    detected ||= readSevenSegment(image);
  } catch {}
  if (mode !== 'live' || request !== cameraRequest) return;
  if (detected) {
    get('meter-value').value = detected;
    meterMessage = 'Suggested reading: '+detected+' V. Verify it against the display, then select Set reading.';
  } else {
    meterMessage = 'The digits could not be read. Try a tighter, level crop or type the value.';
  }
  drawMeasurement();
}

function showView(next, updateHash = true) {
  if (next === 'instruments') {
    if (updateHash && location.hash !== '#instruments') history.pushState(null,'','#instruments');
    showView('overview',false);
    requestAnimationFrame(()=>get('instruments').scrollIntoView());
    document.querySelector('.nav-item[data-view=instruments]').setAttribute('aria-current','location');
    return;
  }
  const catalogTab = document.querySelector('.nav-item[data-view=instruments]');
  const withinLab = ['workspace','manual'].includes(next) || Object.hasOwn(instrumentRoutes,next);
  catalogTab.classList.toggle('active',withinLab);
  if (withinLab) catalogTab.setAttribute('aria-current','location');
  else catalogTab.removeAttribute('aria-current');
  if (next === 'scan-samples') {
    showView('lookup',false);
    requestAnimationFrame(()=>get('scan-samples').scrollIntoView());
    return;
  }
  if (next !== 'lookup') lookup?.stop();
  if (next !== 'workspace' && mode === 'live' && (stream || !get('workspace').hidden && !source)) {
    stopCamera();
    resetFrame();
    cameraMessage = 'Enable the camera to start a new scan.';
    render();
  }
  if (!Object.hasOwn(labels,next)) next = 'overview';
  for (const view of Object.keys(labels)) {
    get(view).hidden = next !== view;
    const button = document.querySelector('.nav-item[data-view="'+view+'"]');
    if (!button) continue;
    const active = next === view;
    button.classList.toggle('active',active);
    if (active) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  }
  get('bench-tabs').hidden = next !== 'workspace' && !Object.hasOwn(instrumentRoutes,next);
  get('bench-tabs').querySelectorAll('a').forEach(link => {
    if (link.hash === '#'+next) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  });
  get('crumb-current').textContent = labels[next];
  get('crumb-back').hidden = !['workspace','manual'].includes(next) && !Object.hasOwn(instrumentRoutes,next);
  if (updateHash && location.hash !== '#'+next) history.pushState(null,'','#'+next);
  if (next === 'observations') drawLog();
  if (next === 'workspace') requestAnimationFrame(drawOverlay);
  window.scrollTo(0,0);
}

function drawLog() {
  get('export').disabled = !records.length;
  get('log-status').textContent = records.length ? records.length+' observation'+(records.length === 1 ? '' : 's')+' recorded.' : 'No observations yet. Scan a circuit or enter a reading, then choose Log observation.';
  if (!records.length) {
    get('log-table').replaceChildren();
    return;
  }
  const table = document.createElement('table');
  table.innerHTML = '<thead><tr><th scope="col">Time</th><th scope="col">Source</th><th scope="col">LED voltage</th><th scope="col">Finding</th><th scope="col">Notes</th></tr></thead>';
  const body = table.createTBody();
  [...records].reverse().forEach(record => {
    const row = body.insertRow();
    [new Date(record.date).toLocaleString(),record.mode,record.reading ? record.reading+' V DC' : '—',record.finding,record.note || '—'].forEach(value => {
      row.insertCell().textContent = value;
    });
  });
  get('log-table').replaceChildren(table);
}

function saveObservation(note = '') {
  if (!scanned && !reading()) return;
  records.push({date:new Date().toISOString(),mode:mode === 'demo' ? 'Demo' : (source === 'photo' ? 'Photo' : 'Live camera'),reading:reading(),finding:scanned ? result()[1] : 'Reading only',note});
  try { localStorage.setItem('lablens-observations-v1',JSON.stringify(records)); }
  catch { storageAvailable = false; }
  drawMeasurement();
  showView('observations');
  if (!storageAvailable) get('log-status').textContent += ' Download the CSV to keep this session.';
}

function download() {
  function field(value) {
    const text = String(value ?? '');
    const safe = /^[=+@\t\r\n]/.test(text.trimStart()) || (/^-/.test(text) && !/^-\d+(?:\.\d+)?$/.test(text)) ? "'"+text : text;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  const rows = [['Timestamp','Experiment','Source','LED voltage (V DC)','Finding','Notes'],...records.map(r=>[r.date,'LED series circuit',r.mode,r.reading,r.finding,r.note])];
  const url = URL.createObjectURL(new Blob([rows.map(row=>row.map(field).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'lablens-led-observations.csv';
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

document.querySelectorAll('[data-icon]').forEach(node => {node.innerHTML = icon(node.dataset.icon);});
document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click',()=>showView(button.dataset.view)));
window.addEventListener('hashchange',()=>showView(location.hash.slice(1),false));
new ResizeObserver(drawOverlay).observe(feed);
get('sample').addEventListener('load',drawOverlay);
get('select-demo').onclick = () => changeMode('demo');
get('select-live').onclick = () => changeMode('live');
get('retry-camera').onclick = startCamera;
get('run').onclick = scan;
get('fix').onclick = () => {
  demoFixed = !demoFixed;
  scanned = !demoFixed;
  render();
};
get('annotations').onclick = () => {annotations = !annotations; render();};
get('target').onclick = () => {
  selection = selection === 'target' ? null : 'target';
  start = end = null;
  cameraMessage = selection ? 'Tap the intended jumper hole on the negative rail.' : 'Target selection canceled.';
  render();
};
get('upload').onclick = () => get('photo-input').click();
get('photo-input').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || mode !== 'live') return;
  stopCamera();
  resetFrame();
  meter = meterMessage = liveReadingSource = '';
  get('meter-value').value = '';
  const request = cameraRequest;
  const url = URL.createObjectURL(file);
  photo.onload = () => {
    URL.revokeObjectURL(url);
    if (mode !== 'live' || request !== cameraRequest) return;
    source = 'photo';
    cameraMessage = 'Set the intended rail hole as the target, then scan the photo.';
    render();
  };
  photo.onerror = () => {
    URL.revokeObjectURL(url);
    if (mode !== 'live' || request !== cameraRequest) return;
    cameraMessage = 'This image could not be opened. Try a JPEG, PNG or WebP photo.';
    render();
  };
  photo.src = url;
  cameraMessage = 'Opening photo.';
  render();
};
feed.addEventListener('pointerdown',event=>{
  if (!selection || !event.isPrimary || event.button !== 0) return;
  const position = point(event);
  if (!position) return;
  if (selection === 'target') {
    target = position;
    selection = null;
    cameraMessage = 'Target set. Scan to compare the blue jumper marker with this point.';
    render();
    return;
  }
  start = end = position;
  feed.setPointerCapture(event.pointerId);
  drawOverlay();
});
feed.addEventListener('pointermove',event=>{
  if (selection !== 'meter' || !start || !event.isPrimary) return;
  end = point(event,true);
  drawOverlay();
});
feed.addEventListener('pointerup',event=>{
  if (selection !== 'meter' || !start || !event.isPrimary) return;
  end = point(event,true) || start;
  const box = {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(end.x-start.x),h:Math.abs(end.y-start.y)};
  selection = start = end = null;
  cameraMessage = 'Meter crop selected. Check the result in Measurements.';
  render();
  scanMeter(box,frameBounds());
});
feed.addEventListener('pointercancel',()=>{
  start = end = null;
  drawOverlay();
});
window.addEventListener('keydown',event=>{
  if (event.key !== 'Escape' || !selection) return;
  selection = start = end = null;
  cameraMessage = 'Selection canceled.';
  render();
});
get('meter-scan').onclick = selectMeter;
get('meter-form').onsubmit = event => {
  event.preventDefault();
  const input = get('meter-value');
  if (!input.value || !Number.isFinite(input.valueAsNumber)) {
    meterMessage = 'Enter a numeric DC voltage reading.';
  } else {
    meter = input.value;
    liveReadingSource = 'Confirmed by you';
    meterMessage = 'Reading set. Select Log observation to save it.';
  }
  drawMeasurement();
};
get('voice').onclick = () => {
  voice = !voice;
  get('voice').setAttribute('aria-pressed',String(voice));
  if (voice) speak(result()[2]);
  else window.speechSynthesis?.cancel();
};
if (SpeechInput) {
  const command = get('voice-command');
  command.hidden = false;
  command.onclick = () => {
    if (listening) return;
    const recognition = new SpeechInput();
    recognition.lang = 'en-IN';
    recognition.onstart = () => {
      listening = true;
      command.setAttribute('aria-pressed','true');
      speak(''); // Cancel active guidance during listening.
    };
    recognition.onend = () => {
      listening = false;
      command.setAttribute('aria-pressed','false');
    };
    recognition.onerror = () => speak('Voice input unavailable. Use the workspace controls.');
    recognition.onresult = event => {
      const words = event.results[0][0].transcript.toLowerCase();
      if (words.includes('scan')) scan();
      else if (words.includes('manual') || words.includes('guide')) showView('manual');
      else if (words.includes('observation') || words.includes('log')) get('add-note').click();
      else if (words.includes('help') || words.includes('repeat')) speak(result()[2]);
      else speak('Try scan circuit, open manual, log observation, or repeat guidance.');
    };
    try {recognition.start();}
    catch {speak('Voice input unavailable. Use the workspace controls.');}
  };
}
get('add-note').onclick = () => get('note-dialog').showModal();
get('note-form').onsubmit = event => {
  event.preventDefault();
  const note = get('note');
  saveObservation(note.value.trim());
  note.value = '';
  get('note-dialog').close();
};
get('cancel-note').onclick = () => get('note-dialog').close();
get('export').onclick = download;
window.addEventListener('pagehide',()=>{
  stopCamera();
  if (mode === 'live' && source === 'camera') {
    resetFrame();
    cameraMessage = 'Enable the camera to start a new scan.';
    render();
  }
});
const catalog = fetch('experiments.json').then(response => {
  if (!response.ok) throw Error('Catalog unavailable');
  return response.json();
});
const lookup = initLookup(id => showView(id === 'breadboard' ? 'workspace' : id),catalog);
initInstruments(catalog);
showView(location.hash.slice(1),false);
render();
