import { describe, expect, it } from 'vitest';
import { funnelBoxes, pieRadius, sector, squarify, treemapParts } from '../src/partChart.js';

describe('Treemap areas',()=>{
  it('groups adjacent values into balanced rows and preserves every proportion',()=>{
    const box={x:12,y:8,w:540,h:260};
    const values=[58,53,50,46,40,40,38,38,36,35];
    const total=values.reduce((sum,v)=>sum+v);
    const parts=squarify(values,box);
    expect(parts).toHaveLength(values.length);
    expect(parts[2].x).toBe(12);
    expect(parts[3].x).toBeGreaterThan(12);
    parts.forEach((p,i)=>{
      expect(p.w*p.h).toBeCloseTo(values[i]/total*box.w*box.h,7);
      expect(p.x).toBeGreaterThanOrEqual(box.x);
      expect(p.y).toBeGreaterThanOrEqual(box.y);
      expect(p.x+p.w).toBeLessThanOrEqual(box.x+box.w+1e-8);
      expect(p.y+p.h).toBeLessThanOrEqual(box.y+box.h+1e-8);
      for(const q of parts.slice(0,i)){
        const w=Math.min(p.x+p.w,q.x+q.w)-Math.max(p.x,q.x);
        const h=Math.min(p.y+p.h,q.y+q.h)-Math.max(p.y,q.y);
        expect(Math.min(w,h)).toBeLessThan(1e-8);
      }
    });
  });
  it('sorts by visible group totals without changing the click targets',()=>{
    const data=[
      {label:'A',index:0,amount:49,color:'#ccc',children:[{label:'A1',amount:49}]},
      {label:'B',index:1,amount:51,color:'#ddd',children:[{label:'B1',amount:19},{label:'B2',amount:31},{label:'tiny',amount:1}]},
    ];
    const parts=treemapParts(data,500);
    expect(parts.map(p=>[p.index,p.amount])).toEqual([[1,50],[0,49]]);
    expect(parts[0].children?.map(c=>c.label)).toEqual(['B2','B1']);
    expect(data[1].children).toHaveLength(3);
    expect(squarify([],{x:0,y:0,w:150,h:100})).toEqual([]);
  });
});

describe('Sector geometry',()=>{
  it('allows full-circle slices and concentric rings without a seam',()=>{
    const whole=sector(0,2*Math.PI,50,30);
    expect(whole.match(/A/g)).toHaveLength(4);
    expect(whole).not.toMatch(/NaN|Infinity/);
    expect(sector(0,Math.PI/2,10,0)).toMatch(/L0 0Z$/);
  });
  it('leaves room for leader lines unless value labels are hidden',()=>{
    expect(pieRadius(250,160,false)).toBe(64);
    expect(pieRadius(288,193.22,true)).toBeCloseTo(71.5,0);
    expect(pieRadius(640,300,true)).toBeLessThan(120);
    expect(pieRadius(0,64,true)).toBe(0);
  });
});

it('centers funnel bars relative to the widest stage, keeping the selected order',()=>{
  const bars=funnelBoxes([10,40,20],{x:10,y:20,w:200,h:90});
  expect(bars.map(b=>b.w)).toEqual([50,200,100]);
  expect(bars.map(b=>b.x+b.w/2)).toEqual([110,110,110]);
  expect(bars[0].y).toBe(20);
  expect(bars[2].y+bars[2].h).toBeCloseTo(110);
  expect(funnelBoxes([0,0],{x:0,y:0,w:200,h:90})).toEqual([]);
});
