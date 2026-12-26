import {expect,it} from 'vitest';
import {observedGrid} from './observedChart';
it('requires explicit bounded axes and never infers a chart role or a coordinate origin',()=>{
 const record={type:747,heatMapOrigin:99,heatMapXMin:0,heatMapYMin:0,
   heatMapXMax:90,heatMapYMax:60,heatMapRows:10,heatMapColumns:8};
 expect(observedGrid(record)).toEqual({xMax:90,yMax:60,rows:10,columns:8});
 for(const patch of [{heatMapXMin:-1},{heatMapYMin:undefined},{heatMapXMax:0},{heatMapColumns:33},{heatMapRows:1.5}])
   expect(observedGrid({...record,...patch})).toBeUndefined();
});
