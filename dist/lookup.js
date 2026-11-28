import {describeFrame,rankFrame} from './lookup-vision.js';

export function initLookup(openWorkspace,catalog) {
  const $ = id => document.getElementById(id);
  const video = $('lookup-video');
  const image = $('lookup-image');
  const status = $('lookup-status');
  const sourceLabel = $('lookup-source');
  const scanButton = $('lookup-scan');
  const result = $('lookup-result');
  const select = $('lookup-select');
  let stream, source, generation = 0, request = 0;

  function stop() {
    generation++;
    request++;
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    video.hidden = true;
    if (source === video) {
      source = null;
      sourceLabel.textContent = 'Choose a camera, photo, or sample frame.';
    }
    $('lookup-empty').hidden = Boolean(source);
    scanButton.disabled = !source;
  }

  function node(tag,text,className) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function showRecord(record, reason) {
    status.textContent = reason;
    result.replaceChildren(
      node('h3',record.instrument),node('p',record.about),
      node('h4',record.title),node('p',record.objective)
    );
    const btn = node('button','Open experiment workspace','button primary');
    btn.type = 'button';
    btn.onclick = () => openWorkspace(record.id);
    result.append(btn);
    $('lookup-fallback').hidden = false;
    select.value = record.id;
  }

  function loadImage(url) {
    return new Promise((resolve,reject)=>{
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  }

  const references = catalog.then(async records => {
    const groups = await Promise.all(records.map(async record => {
      const paths = [record.id+'.webp'];
      if (record.id !== 'breadboard') paths.push('references/'+record.id+'.webp');
      return Promise.all(paths.map(async path => ({record,description:describeFrame(await loadImage(path))})));
    }));
    return groups.flat();
  });
  references.catch(()=>{});

  async function scan() {
    if (!source || (source === video && video.readyState < 2)) return;
    const scanId = ++request;
    result.replaceChildren();
    select.value = '';
    status.textContent = 'Comparing the frame with the lab catalog…';
    try {
      const capture = document.createElement('canvas');
      const width = source.videoWidth || source.naturalWidth;
      const height = source.videoHeight || source.naturalHeight;
      const scale = Math.min(1,1400/Math.max(width,height));
      capture.width = Math.round(width*scale);
      capture.height = Math.round(height*scale);
      capture.getContext('2d').drawImage(source,0,0,capture.width,capture.height);
      const frame = describeFrame(capture);
      const ranked = rankFrame(frame,await references);
      if (scanId !== request) return;
      const [best] = ranked;
      const next = ranked.find(candidate => candidate.record.id !== best.record.id);
      const visualMatch = best.distance < .12 && next.distance-best.distance > .021;
      if (visualMatch && best.distance < .007) {
        showRecord(best.record,'Reference image matched.');
        return;
      }
      status.textContent = 'Reading the front-panel label…';
      const hit = await import('./instrument-ocr.js')
        .then(async module => module.readInstrumentLabel(capture,await catalog,()=>scanId === request))
        .catch(()=>null);
      if (scanId !== request) return;
      if (hit) showRecord(hit.record,'Identified from label: '+hit.keyword.toUpperCase());
      else if (visualMatch) showRecord(best.record,'Possible visual match · confirm the instrument before starting.');
      else {
        status.textContent = 'No clear visual match. Try a straight-on frame with one instrument, or choose its lab below.';
        $('lookup-fallback').hidden = false;
      }
    } catch {
      if (scanId === request) status.textContent = 'Could not compare this frame. Try a sample image or choose a lab below.';
    }
  }

  async function showImage(url, description, autoScan) {
    stop();
    const id = generation;
    source = null;
    image.hidden = true;
    $('lookup-empty').hidden = false;
    scanButton.disabled = true;
    result.replaceChildren();
    select.value = '';
    status.textContent = 'Opening image…';
    try {
      const loaded = await loadImage(url);
      if (id !== generation) return;
      image.src = url;
      await image.decode();
      if (id !== generation) return;
      source = loaded;
      image.hidden = false;
      $('lookup-empty').hidden = true;
      sourceLabel.textContent = description;
      status.textContent = 'Image ready to scan.';
      scanButton.disabled = false;
      if (autoScan) scan();
    } catch {
      if (id === generation) status.textContent = 'Could not open this image. Use a JPEG, PNG, or WebP photo.';
    }
  }

  $('lookup-camera').onclick = async () => {
    stop();
    const id = generation;
    source = null;
    image.hidden = true;
    $('lookup-empty').hidden = false;
    scanButton.disabled = true;
    result.replaceChildren();
    select.value = '';
    status.textContent = 'Waiting for camera permission…';
    try {
      const incoming = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
      if (id !== generation) {
        incoming.getTracks().forEach(track=>track.stop());
        return;
      }
      stream = incoming;
      video.srcObject = stream;
      await video.play();
      if (id !== generation) return;
      source = video;
      video.hidden = false;
      $('lookup-empty').hidden = true;
      sourceLabel.textContent = 'Live camera';
      status.textContent = 'Fill the frame with the front panel and select Identify instrument.';
      scanButton.disabled = false;
    } catch {
      if (id !== generation) return;
      stop();
      status.textContent = 'Camera unavailable. Upload a photo or use a sample frame.';
    }
  };
  $('lookup-file').onchange = async ({target}) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    try { await showImage(url,'Uploaded photo',true); }
    finally { URL.revokeObjectURL(url); }
  };
  scanButton.onclick = scan;
  window.addEventListener('pagehide',stop);

  catalog.then(records=>{
    select.add(new Option('Choose an instrument',''));
    records.forEach(record=>{
      select.add(new Option(record.instrument,record.id));
      const card = node('button','','instrument-card');
      card.type = 'button';
      const visual = node('span','','instrument-image');
      const img = new Image();
      img.src = record.id+'.webp';
      img.alt = '';
      img.loading = 'lazy';
      visual.append(img);
      const detail = node('span','','instrument-details');
      detail.append(node('strong',record.instrument),node('small',record.title));
      card.append(visual,detail);
      card.onclick = () => {
        showImage(img.src,'Sample frame · '+record.instrument,true);
        $('lookup').scrollIntoView({block:'start'});
      };
      $('lookup-samples').append(card);
    });
    select.onchange = () => {
      const chosen = records.find(item=>item.id === select.value);
      if (chosen) {
        request++;
        showRecord(chosen,'Selected from the demo database.');
      }
    };
    $('lookup-fallback').hidden = false;
  }).catch(()=>{ status.textContent = 'The sample lab catalog could not be loaded. Refresh to try again.'; });
  return {stop};
}
