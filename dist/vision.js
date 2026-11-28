const markerNames = ['led', 'resistor', 'wire'];

export function findMarkers({data, width, height}) {
  const labels = new Uint8Array(width * height);
  for (let p = 0; p < labels.length; p++) {
    const [r, g, b] = [data[p * 4], data[p * 4 + 1], data[p * 4 + 2]];
    if (r > 112 && b > 105 && Math.min(r, b) > g * 1.53) labels[p] = 1;
    else if (g > 118 && g > r * 1.16 && g > b * 1.65) labels[p] = 2;
    else if (b > 123 && b > r * 1.65 && b > g * 1.26) labels[p] = 3;
  }
  const largest = [null, null, null];
  const queue = new Int32Array(labels.length);
  for (let start = 0; start < labels.length; start++) {
    const label = labels[start];
    if (!label) continue;
    labels[start] = 0;
    queue[0] = start;
    let count = 1, sumX = 0, sumY = 0;
    for (let cursor = 0; cursor < count; cursor++) {
      const point = queue[cursor];
      const x = point % width;
      const y = Math.floor(point / width);
      sumX += x;
      sumY += y;
      const neighbors = [x > 0 ? point - 1 : -1, x + 1 < width ? point + 1 : -1, point - width, point + width];
      for (const neighbor of neighbors) {
        if (labels[neighbor] !== label) continue;
        labels[neighbor] = 0;
        queue[count++] = neighbor;
      }
    }
    const previous = largest[label - 1];
    if (count >= 10 && count < labels.length * .085 && (!previous || count > previous.count)) {
      largest[label - 1] = {x: sumX / count / width, y: sumY / count / height, count};
    }
  }
  return Object.fromEntries(markerNames.map((name, i) => [name, largest[i]]));
}

const segments = {
  '1110111':'0','0010010':'1','1011101':'2','1011011':'3','0111010':'4',
  '1101011':'5','1101111':'6','1010010':'7','1111111':'8','1111011':'9'
};

function otsu(values) {
  const counts = new Uint32Array(256);
  let sum = 0;
  for (const value of values) {
    counts[value]++;
    sum += value;
  }
  let best = 0, threshold = 0, leftCount = 0, leftSum = 0;
  for (let value = 0; value < counts.length; value++) {
    leftCount += counts[value];
    leftSum += counts[value] * value;
    const rightCount = values.length - leftCount;
    if (!leftCount || !rightCount) continue;
    const delta = leftSum / leftCount - (sum - leftSum) / rightCount;
    const score = leftCount * rightCount * delta * delta;
    if (score > best) {
      threshold = value;
      best = score;
    }
  }
  return threshold;
}

export function readSevenSegment({data, width, height}) {
  if (width < 16 || height < 12) return null;
  const values = new Uint8Array(width * height);
  for (let p = 0; p < values.length; p++) {
    values[p] = data[p * 4] * .299 + data[p * 4 + 1] * .587 + data[p * 4 + 2] * .114;
  }
  const threshold = otsu(values);
  const darkCount = values.reduce((sum, value) => sum + Number(value <= threshold), 0);
  const darkText = darkCount < values.length / 2;
  const foreground = (x, y) => Number((values[y * width + x] <= threshold) === darkText);
  const columnCounts = Array.from({length: width}, (_, x) => {
    let count = 0;
    for (let y = 0; y < height; y++) count += foreground(x, y);
    return count;
  });
  const groups = [];
  for (let x = 0; x < width; x++) {
    const start = x;
    while (x < width && columnCounts[x] >= Math.max(2, height * .035)) x++;
    if (x - start >= 2) groups.push({start, end: x});
  }
  if (!groups.length || groups.length > 8) return null;
  let firstRow = height, lastRow = 0;
  for (let y = 0; y < height; y++) {
    let active = 0;
    for (let x = 0; x < width; x++) active += foreground(x, y);
    if (active < Math.max(2, width * .035)) continue;
    firstRow = Math.min(firstRow, y);
    lastRow = y;
  }
  const glyphHeight = lastRow - firstRow + 1;
  if (glyphHeight < height * .48) return null;
  function fill(x1, x2, y1, y2, group) {
    const span = group.end - group.start;
    let pixels = 0, total = 0;
    for (let y = Math.floor(firstRow + glyphHeight * y1); y < Math.ceil(firstRow + glyphHeight * y2); y++) {
      for (let x = Math.floor(group.start + span * x1); x < Math.ceil(group.start + span * x2); x++) {
        pixels += foreground(x, y);
        total++;
      }
    }
    return total ? pixels / total : 0;
  }
  let result = '';
  for (const group of groups) {
    const upper = fill(0, 1, 0, .30, group);
    const lower = fill(0, 1, .80, 1, group);
    const middle = fill(0, 1, .42, .59, group);
    const ratio = (group.end - group.start) / glyphHeight;
    if (ratio < .28) {
      if (lower > .23 && upper < .09 && middle < .11) { result += '.'; continue; }
      if (upper > .18 && lower > .18) { result += '1'; continue; }
    }
    if (ratio > .30 && middle > .45 && upper < .07 && lower < .07) { result += '-'; continue; }
    const regions = [
      [.30,.70,0,.18],[0,.25,.20,.43],[.75,1,.20,.43],[.30,.70,.43,.57],
      [0,.25,.58,.80],[.75,1,.58,.80],[.30,.70,.82,1]
    ];
    const pattern = regions.map(([x1,x2,y1,y2]) => fill(x1,x2,y1,y2,group) >= .26 ? '1' : '0').join('');
    if (!(pattern in segments)) return null;
    result += segments[pattern];
  }
  return /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(result) ? result : null;
}
