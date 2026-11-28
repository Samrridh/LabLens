const benches = [
  {id:'breadboard',name:'Breadboard circuit',lesson:'LED series circuit'},
  {id:'multimeter',name:'Digital multimeter',lesson:'Ohm’s law verification', sample:[['Voltage','1.96 V'],['Current','6.00 mA'],['Calculated resistance','327 Ω']], outcome:'Divide 1.96 V by 0.006 A to get approximately 327 Ω, close to a nominal 330 Ω resistor.'},
  {id:'oscilloscope',name:'Oscilloscope',lesson:'Waveform amplitude and frequency',sample:[['Horizontal scale','0.5 ms/div'],['One period','2 divisions'],['Calculated frequency','1 kHz']],outcome:'Two divisions at 0.5 ms per division give a 1 ms period. The inverse is 1 kHz.'},
  {id:'power-supply',name:'DC power supply',lesson:'Constant voltage and current limiting',sample:[['Set voltage','12.00 V'],['Current limit','0.50 A'],['Example load','24 Ω']],outcome:'A 24 Ω load would draw 0.50 A at 12 V. A lower resistance can push the supply into current limiting.'},
  {id:'function-generator',name:'Function generator',lesson:'Signal generation and waveform comparison',sample:[['Waveform','Square'],['Set frequency','1 kHz'],['Expected period','1 ms']],outcome:'A 1 kHz square wave completes one cycle in 1 ms. At 50% duty cycle, it stays high for 0.5 ms.'}
];

export const instrumentRoutes = Object.fromEntries(benches.filter(bench=>bench.sample).map(bench=>[bench.id,bench.name]));

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function initInstruments(catalog) {
  const tabs = document.getElementById('bench-tabs');
  const grid = document.getElementById('instrument-grid');
  for (const bench of benches) {
    const route = bench.sample ? bench.id : 'workspace';
    const tab = element('a',bench.name);
    tab.href = '#'+route;
    tabs.append(tab);
    const card = element('a','','instrument-card');
    card.href = tab.href;
    card.innerHTML = '<span class="instrument-image"><img src="'+bench.id+'.webp" alt="" loading="lazy"></span>'+
      '<span class="instrument-details"><strong>'+bench.lesson+'</strong><small>'+bench.name+'</small></span>';
    grid.append(card);
    if (!bench.sample) continue;

    const page = element('section','','bench-page');
    page.id = route;
    page.hidden = true;
    page.innerHTML = '<div class="intro"><div><div class="eyebrow">ELECTRONICS LAB · DEMO CATALOG</div><h1>'+
      bench.name+'</h1><p>'+bench.lesson+'</p></div><a class="button" href="#lookup">Scan instrument</a></div>'+
      '<div class="workgrid"><div class="card bench-visual"><div class="card-head"><h2>Instrument view</h2><span class="feed-badge">REFERENCE IMAGE</span></div>'+
      '<img src="'+bench.id+'.webp" alt="'+bench.name+'"><div class="feed-footer"><span>Use the example to practice interpreting a reading.</span>'+
      '<button class="button primary" type="button">Show sample analysis</button></div><div class="bench-readings" hidden aria-live="polite"></div></div>'+
      '<article class="card article bench-guide"><h2>Experiment guide</h2><div class="bench-catalog"><p>Loading demo experiment…</p></div></article></div>';
    document.getElementById('workspace').before(page);
    const reveal = page.querySelector('button');
    const readings = page.querySelector('.bench-readings');
    const values = element('dl');
    for (const [name,value] of bench.sample) {
      const measurement = element('div');
      measurement.append(element('dt',name),element('dd',value));
      values.append(measurement);
    }
    readings.append(element('h3','Sample analysis'),values,element('p',bench.outcome));
    reveal.setAttribute('aria-expanded','false');
    reveal.onclick = () => {
      readings.hidden = !readings.hidden;
      reveal.setAttribute('aria-expanded',String(!readings.hidden));
      reveal.textContent = readings.hidden ? 'Show sample analysis' : 'Hide sample analysis';
    };
    const guide = page.querySelector('.bench-catalog');
    catalog.then(records => {
      const record = records.find(item=>item.id === bench.id);
      if (!record) throw Error('Missing experiment');
      const procedure = element('ol');
      procedure.append(...record.steps.map(step=>element('li',step)));
      guide.replaceChildren(element('p',record.code,'lookup-code'),element('p',record.objective),
        element('h3','Equipment'),element('p',record.equipment),element('h3','Procedure'),procedure,
        element('h3','What to record'),element('p',record.observations));
    }).catch(()=>{guide.textContent = 'The demo experiment is unavailable. Refresh to try again.';});
  }
}
