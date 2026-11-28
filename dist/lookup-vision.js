const size = 32;
export function describeFrame(source) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source,0,0,size,size);
  const {data} = ctx.getImageData(0,0,size,size);
  const light = [], color = [];
  for (let i = 0; i < data.length; i += 4) {
    const [r,g,b] = data.subarray(i,i+3);
    light.push((.299*r+.587*g+.114*b)/255);
    color.push((r-g)/255,(g-b)/255);
  }
  const average = light.reduce((a,b)=>a+b,0)/light.length;
  return {light:light.map(v=>v-average),color,average};
}

export function rankFrame(frame, references) {
  return references.map(({record,description}) => {
    const meanDistance = (a,b) => a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length;
    const distance = meanDistance(frame.light,description.light) +
      .65*meanDistance(frame.color,description.color) + .3*Math.abs(frame.average-description.average);
    return {record,distance};
  }).sort((a,b)=>a.distance-b.distance);
}
