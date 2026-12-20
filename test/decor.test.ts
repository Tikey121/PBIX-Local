import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { actionStyle, frameShadow, frameStyle, imageFit, imagePadding, navigatorShape, pageBackground, reportImage, shapeStyle, stateProperties, type DecorOptions } from '../src/decor.js';
import { tileGrid, tileValue } from '../src/cards.js';
import { slicerGrid } from '../src/slicerVisual.js';
import { growthTrend, narrativeSummary } from '../src/narrativeText.js';
import { paintOf, readReport, themeColor, themeProperties, type Page, type Report, type Visual } from '../src/report.js';

const lit = (Value:string) => ({expr:{Literal:{Value}}});
const props = (properties:object, id?:string) => ({properties,...(id?{selector:{id}}:{})});
const visual = (type:string, objects={}, container={}) => ({type,w:200,h:50,objects,container}) as Visual;
const report = (overrides={}) => ({theme:['#008844'],...overrides}) as Report;
const options:DecorOptions = {report:report(),palette:['#008844'],scale:1,image:name=>'blob:'+name,lookup:()=>undefined};

describe('Visual decoration',()=>{
  it('keeps default, selected and hover states independent of JSON order',()=>{
    const items=[props({text:lit("'hover'")},'hover'),props({text:lit("'active'")},'selected'),
      props({text:lit("'normal'")},'default'),props({show:lit('true')})];
    expect(stateProperties(items)).toMatchObject({text:lit("'normal'"),show:lit('true')});
    const button=visual('actionButton',{text:items});
    expect(actionStyle(button,options).label).toBe('normal');
    expect(actionStyle(button,options,'hover').label).toBe('hover');
    expect(actionStyle(button,options,'selected').label).toBe('active');
    expect(actionStyle(button,options).label).toBe('normal');
  });
  it('combines base, visual and style defaults without replacing explicit overrides',()=>{
    const themes=[
      {visualStyles:{'*':{'*':{background:[{show:true,transparency:10}]}}}},
      {visualStyles:{actionButton:{'*':{background:[{transparency:20},{$id:'hover',transparency:50}]},
        Outline:{background:[{color:{solid:{color:'#c0ffee'}}}]}}}}
    ];
    const defaults=themeProperties(themes,'actionButton','background','Outline');
    expect(defaults.transparency).toBe(20);
    expect(paintOf(defaults.color,[])).toBe('#c0ffee');
    expect(themeProperties(themes,'actionButton','background','Outline','hover').transparency).toBe(50);
    const object=visual('actionButton',{}, {background:[props({show:lit('false')})]});
    expect(frameStyle(object,report({styleThemes:themes}),[],1,true).background).toBeUndefined();
    expect(themeColor({ColorId:1,Percent:0},[])).toBe('#000000');
  });
  it('preserves bookmark group ids and the named base even without an embedded theme',()=>{
    const files=new Map<string,Uint8Array>();
    const put=(path:string,object:object)=>files.set('Report/definition/'+path,strToU8(JSON.stringify(object)));
    put('report.json',{themeCollection:{baseTheme:{name:'Fluent2-current'}}});
    put('bookmarks/bookmarks.json',{items:[{name:'g1',displayName:'Sales',children:['m1']}]});
    put('bookmarks/m1.bookmark.json',{name:'m1',displayName:'Overview'});
    const r=readReport(files)!;
    expect(r.bookmarks[0]).toMatchObject({name:'m1',group:'Sales',groupId:'g1'});
    expect(pageBackground({} as Page,r)).toBe('#f7f7f7');
    expect(frameStyle(visual('barChart'),r,[],1,false)).toMatchObject({radius:'8px',background:'#ffffff'});
    expect(frameStyle(visual('textbox'),r,[],1,true).background).toBeUndefined();
    expect(frameStyle(visual('slicer'),r,[],1,false).border).toBe('');
  });
  it('treats the fill, stroke and container shadow independently',()=>{
    const v=visual('shape',{
      shape:[props({tileShape:lit("'rectangle'")})],
      fill:[props({transparency:lit('100D')},'default')],
      outline:[props({weight:lit('4D')},'default')],
    });
    expect(shapeStyle(v,options)).toMatchObject({kind:'rectangle',weight:4,background:'transparent'});
    const shadow={show:lit('true'),position:lit("'Inner'"),shadowBlur:lit('0D'),shadowSpread:lit('0D'),shadowDistance:lit('3D'),angle:lit('90D'),transparency:lit('0D')};
    expect(frameShadow(shadow,[],1)).toBe('inset 0px 3px 0px 0px #000000');
    expect(frameShadow({...shadow,show:lit('false')},[],1)).toBe('');
  });
  it('reads old images, PBIR source files and button fills without importing external URLs',()=>{
    const resource={expr:{ResourcePackageItem:{ItemName:'photo.png'}}};
    expect(reportImage(resource)).toBe('photo.png');
    expect(reportImage({image:{url:resource}})).toBe('photo.png');
    expect(reportImage({image:{url:lit("'https://example.com/image'")}})).toBeUndefined();
    const button=visual('actionButton',{fill:[props({show:true,image:{image:{url:resource}}})]});
    expect(actionStyle(button,options).fillImage).toBe('blob:photo.png');
    expect(imageFit('Stretch')).toBe('fill');
    expect(imageFit('Fill')).toBe('cover');
    expect(imageFit('Fit')).toBe('contain');
  });
});

describe('Dynamic text templates',()=>{
  it('binds extremes and shares to output roles of their own calculation',()=>{
    const rows=[['North',20],['South',10],['East',50]];
    expect(narrativeSummary('HighPointLowPointSummary',rows,10000)).toEqual({TemplateIdColumnRole:10001,V1:50,V2:'East',V3:10,V4:'South',V5:4});
    expect(narrativeSummary('LargestCategorySummary',rows,11000)).toEqual({TemplateIdColumnRole:11002,V1:'East',V2:.625});
    expect(narrativeSummary('HighPointLowPointSummary',[['A',0],['B',1]],10000)).toBeUndefined();
    expect(narrativeSummary('LargestCategorySummary',[['A',1],['B',1]],11000)).toBeUndefined();
  });
  it('retains unpaired extrema but counts only complete points for quadrants',()=>{
    const points=[['a','N',100,null],['b','S',null,150],['c','W',1,1],['d','E',1,1],['e','N',4,7]];
    expect(narrativeSummary('TopRightHandCornerSummary',points,30000)).toMatchObject({TemplateIdColumnRole:30004,V2:100,V3:150,V5:'a',V6:'b',V7:'N',V8:'S'});
    expect(narrativeSummary('RegionWithMostPointsSummary',points,32000)).toEqual({TemplateIdColumnRole:32001,V1:2,V2:3});
  });
  it('looks for statistically consistent growth without filling gaps or inventing values',()=>{
    const data=Array.from({length:12},(_,i)=>[2000+i,'A',2*i]);
    expect(growthTrend(data.slice().reverse())).toEqual({series:'A',start:2000,end:2011,change:22});
    expect(growthTrend(data.filter((_,i)=>i!==6))).toBeUndefined();
    expect(growthTrend(data.map(([x,k])=>[x,k,10]))).toBeUndefined();
    expect(growthTrend(data.map(([x,k,y])=>[x,k,-Number(y)]))).toBeUndefined();
  });
});


describe('Card, slicer and navigation geometry',()=>{
  it('respects card padding, fixed columns, gap and vertical layouts',()=>{
    const v=visual('cardVisual',{layout:[props({columnCount:lit('2L'),paddingUniform:lit('6L'),columnPadding:lit('4L')})]});
    expect(tileGrid(v,report(),400,200,4)).toMatchObject({columns:2,rows:2,width:192,height:90});
    const stacked=visual('cardVisual',{layout:[props({orientation:lit('1D')})]});
    expect(tileGrid(stacked,report({baseTheme:'Fluent2'}),400,200,2)).toMatchObject({columns:1,rows:2,width:400,height:96});
    expect(tileGrid(stacked,report(),3,8,3)).toMatchObject({width:1,height:1});
  });
  it('distinguishes automatic units, raw display, percentages, text and blanks',()=>{
    expect(tileValue(4500,'#,0.00',{},'ru')).toBe('4,50 тыс.');
    expect(tileValue(4500,'0',{labelDisplayUnits:lit('1D')},'en')).toBe('4500');
    expect(tileValue(0.41,'0.00%',{},'ru')).toBe('41,00%');
    expect(tileValue('Q1.2026',undefined,{},'ru')).toBe('Q1.2026');
    expect(tileValue(null,undefined,{showBlankAs:lit("'—'")},'ru')).toBe('—');
  });
  it('uses authored rows, columns and spacings, counting the separate select-all button',()=>{
    const v=visual('advancedSlicerVisual',{layout:[props({columnCount:lit('3L'),rowCount:lit('7L'),columnPadding:lit('6L'),rowPadding:lit('4L')})]});
    expect(slicerGrid(v,21,312,313)).toEqual({columns:3,rows:7,rowGap:4,columnGap:6});
    expect(slicerGrid(visual('advancedSlicerVisual'),6,273,292)).toMatchObject({columns:3,rows:2});
    const strip=visual('advancedSlicerVisual',{layout:[props({orientation:lit('1D'),maxTiles:lit('5L')})]});
    expect(slicerGrid(strip,5,198,220)).toMatchObject({columns:1,rows:5});
    expect(slicerGrid(strip,8,198,220)).toMatchObject({columns:1,rows:5});
    expect(slicerGrid(visual('slicer'),3,380,74)).toMatchObject({columns:3,rows:1});
    expect(slicerGrid(visual('slicer'),4,300,179)).toMatchObject({columns:2,rows:2});
  });
  it('resolves image insets from the base theme and overrides on each side',()=>{
    const themes=[{visualStyles:{image:{'*':{padding:[{left:0,top:0,right:0,bottom:0}]}}}},
      {visualStyles:{'*':{'*':{padding:[{left:15},{right:15},{top:15},{bottom:15}]}}}}];
    expect(imagePadding(visual('image'),report(),1)).toBe('5px 5px 5px 5px');
    expect(imagePadding(visual('image'),report({styleThemes:themes.slice(0,1)}),1)).toBe('0px 0px 0px 0px');
    const pic=visual('image',{image:[props({sourceFile:{image:{}}})]},{padding:[props({left:lit('3D')})]});
    expect(imagePadding(pic,report({styleThemes:themes}),1)).toBe('15px 15px 15px 3px');
  });
  it('measures the default shadow, rounded tabs and pentagons in visual coordinates',()=>{
    expect(frameShadow({show:lit('true')},[],1)).toMatch(/^7\.07px 7\.07px 10px 3px /);
    expect(navigatorShape('rectanglerounded',160,40,25).radius).toBe(10);
    expect(navigatorShape('pill',160,40).radius).toBe(20);
    expect(navigatorShape('pentagon',180,80).path).toMatch(/^M 90 0 L 180 .* Z$/);
    expect(navigatorShape('tabcuttopcorners',160,40,25).path).toBe('M 10 0 H 150 L 160 10 V 40 H 0 V 10 Z');
  });
  it('keeps a framed blank button distinct from an icon and explicit outlines',()=>{
    const icon=[props({shapeType:lit("'back'")},'default')];
    expect(actionStyle(visual('actionButton',{icon}),options).stroke).toBe(0);
    expect(actionStyle(visual('actionButton',{icon:[props({shapeType:lit("'blank'")},'default')]}),options).stroke).toBe(3);
    const v=visual('actionButton',{icon,outline:[props({show:lit('true'),weight:lit('2D')})],shape:[props({tileShape:lit("'rectangleRounded'"),rectangleRoundedCurve:lit('40L')})]});
    expect(actionStyle(v,options)).toMatchObject({round:20,stroke:2});
  });
});
