// @vitest-environment jsdom
import {render,fireEvent} from '@testing-library/react';
import {expect,it,vi} from 'vitest';
import {CoordinateOptions} from './CoordinateOptions';

it('uses archive bounds only on first selection, never when flipping an existing zero-based document',()=>{
 const observed={heatMapXMin:-50,heatMapXMax:50,heatMapYMin:1,heatMapYMax:100,heatMapColumns:8,heatMapRows:4};
 const change=vi.fn();
 const props={observed,change};
 const {getByRole,rerender}=render(<CoordinateOptions {...props}/>);
 const flip=()=>fireEvent.change(getByRole('combobox'),{target:{value:'bottomRight'}});
 flip();
 expect(change).toHaveBeenLastCalledWith({origin:'bottomRight',xMin:-50,xMax:50,yMin:1,yMax:100,columns:8,rows:4});
 const grid={origin:'topLeft' as const,xMax:50,yMax:50,columns:3,rows:2};
 rerender(<CoordinateOptions {...props} grid={grid}/>);
 flip();
 expect(change).toHaveBeenLastCalledWith({...grid,origin:'bottomRight'});
});
