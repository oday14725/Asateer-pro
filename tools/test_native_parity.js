const os = require('os');
const path = require('path');
const cp = require('child_process');
const Engine = require('./reference/pool_engine.js');
const Preview = require('./reference/pool_assist_preview.js');
const root = path.resolve(__dirname, '..');
const cpp = path.join(root, 'app/src/main/cpp');
const temp = fsMkdtemp();
const exe = path.join(temp, 'native-parity');
const compile = cp.spawnSync('clang++', ['-std=c++17','-O2','-fno-fast-math','-ffp-contract=off','-I'+cpp,
  path.join(cpp,'pool_engine.cpp'),path.join(cpp,'test_native.cpp'),'-o',exe],{encoding:'utf8'});
if(compile.status!==0){console.error(compile.stderr||'clang++ failed');process.exit(2);}
const scenarios=[[1,0,.5,0,0],[.72,.69,.9,.25,-.4],[-1,.13,.32,-.7,.6],[.15,-.99,1,1,1]];
function eq(a,b,label){if(Math.abs(a-b)>1e-8)throw new Error(label+': '+a+' != '+b);}
for(const shot of scenarios){
 const run=cp.spawnSync(exe,shot.map(String),{encoding:'utf8'});if(run.status!==0)throw new Error(run.stderr);
 const native=JSON.parse(run.stdout.trim());
 const balls=[{id:0,x:250,y:250,vx:0,vy:0,in:false}];
 for(let i=1;i<=15;i++){let row=0;while((row+1)*(row+2)/2<i)row++;const idx=i-row*(row+1)/2,d=34.05,dx=d*0.8660254037844386;balls.push({id:i,x:730+row*dx,y:250+(idx-row/2)*d,vx:0,vy:0,in:false});}
 const js=Preview.predict({balls,cue:{x:250,y:250},dir:{x:shot[0],y:shot[1]},power:shot[2],spin:{x:shot[3],y:shot[4]}});
 if(native.steps!==js.steps||native.paths.length!==js.paths.length||native.finalBalls.length!==js.finalBalls.length||native.pockets.length!==js.pockets.length)throw new Error('structural mismatch '+shot);
 for(let i=0;i<js.finalBalls.length;i++){eq(native.finalBalls[i].x,js.finalBalls[i].x,'final x');eq(native.finalBalls[i].y,js.finalBalls[i].y,'final y');}
 for(let i=0;i<js.paths.length;i++){if(native.paths[i].points.length!==js.paths[i].points.length)throw new Error('path length mismatch '+shot);for(let j=0;j<js.paths[i].points.length;j++){eq(native.paths[i].points[j].x,js.paths[i].points[j].x,'path x');eq(native.paths[i].points[j].y,js.paths[i].points[j].y,'path y');}}
}
console.log(`PASS native C++ parity: ${scenarios.length} shot/spin scenarios; tolerance 1e-8`);
function fsMkdtemp(){return require('fs').mkdtempSync(path.join(os.tmpdir(),'asateer-pool-native-'));}
require('fs').rmSync(temp,{recursive:true,force:true});
