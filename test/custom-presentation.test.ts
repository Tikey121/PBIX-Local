import { describe, expect, it } from 'vitest';
import { frameDocument, visualStrings, type Field, type Package } from '../src/custom.js';
import { barCells, isTextFilter, remotePictures, withholdPictures } from '../src/customPresentation.js';
import type { Data } from '../src/bind.js';
import type { Visual } from '../src/report.js';

describe('Embedded custom visuals',()=>{
  const sample:Package={name:'Example',js:'',css:'',r:false,capabilities:{},stringResources:{
    'en-US':{Label:'Options',More:'More'},
    'fr-FR':{Label:'Choix'},
  }};
  it('uses package translations in isolation with fallback to embedded English strings',()=>{
    expect(visualStrings(sample,'fr')).toEqual({locale:'fr-FR',strings:{Label:'Choix',More:'More'}});
    expect(visualStrings(sample,'ru').strings.Label).toBe('Options');
    expect(visualStrings({...sample,stringResources:undefined},'en').strings).toEqual({});
  });
  it('does not interpret resource strings as markup or grant additional hosts',()=>{
    const doc=frameDocument({...sample,stringResources:{'en-US':{Text:'</script><i>not markup</i>'}}},'example',[]);
    expect(doc).toContain('img-src data: blob:;');
    expect(doc).not.toContain('<i>not markup</i>');
    expect(doc).toContain('default-src \'none\'');
  });
  it('recognizes only bound legacy text filters',()=>{
    const filter={type:'textFilter0123',roles:{field:[{label:'Country'}]}} as Visual;
    expect(isTextFilter(filter)).toBe(true);
    expect(isTextFilter({...filter,roles:{}})).toBe(false);
    expect(isTextFilter({...filter,type:'other'})).toBe(false);
  });
  it('distinguishes remote-only sources from mixed sets and preserves the existing allow-list',()=>{
    const pictures=(values:string[])=>[{role:'imageURL',type:'string',measure:false,label:'Source',values}] satisfies Field[];
    const empty=new Set<string>();
    expect(remotePictures(pictures(['http://example.test/a.png','https://img.example.test/a.png']),empty))
      .toEqual({hosts:['example.test','img.example.test'],https:['img.example.test']});
    expect(remotePictures(pictures(['data:image/png;base64,AA==','https://example.test/a.png']),empty)).toBeUndefined();
    expect(remotePictures(pictures(['https://example.test/b.jpg']),new Set(['example.test']))).toBeUndefined();
    expect(empty.size).toBe(0);
  });
});

describe('Grouped table fallback',()=>{
  const base:Data={
    groups:[{label:'Department',ref:{table:'Sales',column:'Department'}},{label:'Period',ref:{table:'Sales',column:'Period'}}],
    measures:[{label:'Total',role:'Values'}],truncated:false,
    rows:[['Branch','B',8.5],['North','B',7],['North','A',6],['West','A',0]],
  };
  it('orders groups by total without rounding underlying values or creating missing cells',()=>{
    const result=barCells(base)!;
    expect(result.columns).toEqual(['A','B']);
    expect(result.rows.map(([name])=>name)).toEqual(['North','Branch','West']);
    expect(result.rows[1][1].get('B')).toBe(8.5);
    expect(result.rows[1][1].has('A')).toBe(false);
    expect(result.rows[2][1].get('A')).toBe(0);
  });
  it('uses the ordinary grid for ambiguous, truncated or signed datasets',()=>{
    expect(barCells({...base,truncated:true})).toBeUndefined();
    expect(barCells({...base,rows:[...base.rows,base.rows[0]]})).toBeUndefined();
    expect(barCells({...base,rows:[...base.rows,['South','A',-1]]})).toBeUndefined();
  });
});

it('holds image fields until consent, without changing other data or the model',()=>{
  const source=['https://allowed.test/a.png','https://other.test/b.jpg','data:image/png;base64,AA==','http://plain.test/x.gif',null];
  const image={role:'ReferenceImageUrl',type:'string',measure:false,label:'Picture',values:source};
  const label={...image,role:'ReferenceName'};
  const ask=withholdPictures([image,label],new Set(['allowed.test']));
  expect([...ask]).toEqual(['other.test']);
  expect(image.values[0]).toBe(source[0]);
  expect(image.values[1]).toMatch(/^data:image/);
  expect(image.values[2]).toBe(source[2]);
  expect(image.values[3]).toMatch(/^data:image/);
  expect(image.values[4]).toBeNull();
  expect(label.values[1]).toBe('https://other.test/b.jpg');
});
