import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chartStrokeColor, createEChartsBaseTheme, renderLegendSwatchSvg } from '../templates/chart-theme.js';

const { themes } = JSON.parse(readFileSync(new URL('../spec.json',import.meta.url)));
const luminance = value => {
  assert.match(value,/^#[\da-f]{6}$/i);
  return value.slice(1).match(/../g).reduce((sum,hex,i)=>{
    const c=parseInt(hex,16)/255;
    return sum+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4));
  },0);
};
const ratio=(a,b)=>{
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
};
let adjusted=0;
for(const {color} of Object.values(themes)){
  for(const bg of [color.bg.surface,color.bg.subtle]){
    const series=Object.values(color.viz).map(color=>({color}));
    const palette=createEChartsBaseTheme({series,bg}).color;
    for(const [i,item] of series.entries()){
      const stroke=chartStrokeColor(item.color,bg);
      assert.ok(ratio(stroke,bg)>=3,[item.color,stroke,bg].join(' '));
      if(ratio(item.color,bg)>=3) assert.equal(stroke,item.color);
      else if(bg===color.bg.surface) adjusted++;
      assert.equal(palette[i],stroke);
      assert.ok(renderLegendSwatchSvg(i,{theme:{series,bg}}).includes('stroke="'+stroke+'"'));
      assert.ok(renderLegendSwatchSvg({...item,stroke:'#ff0000'},{surfaceColor:bg}).includes('stroke="'+stroke+'"'));
    }
  }
}
assert.equal(adjusted,18);
assert.equal(chartStrokeColor('var(--brand)','#fff'),'var(--brand)');
assert.equal(chartStrokeColor('#fff','#fff'),chartStrokeColor('rgb(255 255 255)','rgb(255, 255, 255)'));
assert.ok(ratio(chartStrokeColor('#333','#222'),'#222222')>=3);
console.log('Chart foregrounds checked on 96 backgrounds, including',adjusted,'palette colors below 3:1 on the card.');
