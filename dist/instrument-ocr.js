import Tesseract from './ocr/tesseract.esm.min.js';
const asset = name => new URL('./ocr/'+name,import.meta.url).href;
let worker;
let queue = Promise.resolve();

export function matchLabel(text, records) {
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const words = ' '+normalize(text)+' ';
  const hits = records.flatMap(record => record.keywords
    .filter(keyword => !['trigger','autorange','duty cycle','time/div','volts/div'].includes(keyword))
    .filter(keyword => words.includes(' '+normalize(keyword)+' '))
    .map(keyword => ({record,keyword})));
  return new Set(hits.map(hit=>hit.record.id)).size === 1
    ? hits.sort((a,b)=>b.keyword.length-a.keyword.length)[0] : null;
}

export function readInstrumentLabel(frame, records, current) {
  const job = queue.then(async () => {
    if (!current()) return null;
    worker ??= Tesseract.createWorker('eng',1,{
      workerPath:asset('worker.min.js'),corePath:asset('tesseract-core-lstm.js'),
      langPath:asset(''),workerBlobURL:false
    }).catch(error => { worker = null; throw error; });
    const engine = await worker;
    for (const [x,y,w,h,psm] of [[.30,.085,.41,.061,'7'],[.18,.04,.64,.17,'11'],[0,0,1,1,'11']]) {
      if (!current()) return null;
      const crop = document.createElement('canvas');
      crop.width = Math.min(1600,Math.max(960,frame.width*w));
      crop.height = Math.max(1,Math.round(crop.width*frame.height*h/(frame.width*w)));
      crop.getContext('2d').drawImage(frame,frame.width*x,frame.height*y,frame.width*w,frame.height*h,0,0,crop.width,crop.height);
      await engine.setParameters({tessedit_pageseg_mode:psm});
      const {data:{text}} = await engine.recognize(crop);
      const match = matchLabel(text,records);
      if (match) return match;
    }
    return null;
  });
  queue = job.catch(()=>{});
  return job;
}
