import { expect, it } from 'vitest';
import {summarizeOpen,validOpenReport} from './openReport';

it('keeps open timeline scopes, takes the edited front once and does not leak metadata',()=>{
 const item={id:'same',startTime:0,endTime:1,actionName:'New',memo:'private'};
 const summary=summarizeOpen('Alpha',[item],{
   version:3,active:'Alpha',timelines:['Alpha','Beta'].map(name=>({
     name,document:{version:2,instances:[{...item,actionName:'Old'}],rows:[]},
   })),
 });
 expect(summary).toEqual({names:['Alpha','Beta'],rows:[['New',1],['Old',1]],total:2});
 expect(validOpenReport(summary)).toBe(true);
 expect(validOpenReport({...summary,total:3})).toBe(false);
 expect(validOpenReport({...summary,names:['A','A']})).toBe(false);
 expect(summarizeOpen('Alpha',[item,item])).toBeUndefined();
});
