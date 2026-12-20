
let dashboardTrigger=null;
function showPage(id,button){
const sections=document.querySelectorAll('.calculator-app .calculator-main > section');
sections.forEach(section=>{
const isActive=section.id===id;
section.classList.toggle('active',isActive);
section.setAttribute('aria-hidden',String(!isActive));
});
const navPage=id==='home'?'calculator':id;
document.querySelectorAll('.calculator-nav-link').forEach(link=>{
const isActive=link.dataset.page===navPage;
link.classList.toggle('is-active',isActive);
if(isActive)link.setAttribute('aria-current','page');
else link.removeAttribute('aria-current');
});
window.scrollTo({top:0,behavior:'smooth'});
if(id==='home'){
const target=(button&&button.classList.contains('tool-card'))?button:dashboardTrigger||document.querySelector('.calculator-app .tool-card');
if(target)target.focus();
dashboardTrigger=null;
}else if(button&&button.classList.contains('calculator-nav-link')){
button.focus();
}else{
if(button&&button.classList.contains('tool-card'))dashboardTrigger=button;
const backButton=document.querySelector('#'+id+' .dashboard-back');
if(backButton)backButton.focus();
}
}

const formulas=[
{topic:"Mechanics",name:"Velocity",formula:"v = s / t",unit:"m/s"},
{topic:"Mechanics",name:"Acceleration",formula:"a = (v - u) / t",unit:"m/s²"},
{topic:"Mechanics",name:"Force",formula:"F = m × a",unit:"N"},
{topic:"Mechanics",name:"Work",formula:"W = F × d",unit:"J"},
{topic:"Mechanics",name:"Power",formula:"P = W / t",unit:"W"},
{topic:"Mechanics",name:"Kinetic Energy",formula:"KE = ½ × m × v²",unit:"J"},
{topic:"Waves",name:"Frequency",formula:"f = 1 / T",unit:"Hz"},
{topic:"Waves",name:"Wave Speed",formula:"v = f × λ",unit:"m/s"},
{topic:"Electricity",name:"Ohm's Law",formula:"V = I × R",unit:"V"},
{topic:"Optics",name:"Lens Formula",formula:"1/f = 1/v - 1/u",unit:"metres"}
];

function showFormulas(){
const topic=document.getElementById('topic').value;
const list=formulas.filter(x=>topic==="all"||x.topic===topic);
document.getElementById('formulaList').innerHTML=list.map(x=>
`<div class="formula"><b>${x.name}</b><br>${x.formula}<br><small>${x.topic} | Unit: ${x.unit}</small></div>`).join('');
}

const problems={
velocity:{labels:["Distance (metres)","Time (seconds)"],formula:"v = s / t",unit:"m/s",fn:x=>x[1]===0?null:x[0]/x[1],steps:x=>`${x[0]} / ${x[1]}`},
acceleration:{labels:["Final velocity (m/s)","Initial velocity (m/s)","Time (seconds)"],formula:"a = (v - u) / t",unit:"m/s²",fn:x=>x[2]===0?null:(x[0]-x[1])/x[2],steps:x=>`(${x[0]} - ${x[1]}) / ${x[2]}`},
force:{labels:["Mass (kg)","Acceleration (m/s²)"],formula:"F = m × a",unit:"N",fn:x=>x[0]*x[1],steps:x=>`${x[0]} × ${x[1]}`},
work:{labels:["Force (N)","Displacement (m)"],formula:"W = F × d",unit:"J",fn:x=>x[0]*x[1],steps:x=>`${x[0]} × ${x[1]}`},
power:{labels:["Work (J)","Time (seconds)"],formula:"P = W / t",unit:"W",fn:x=>x[1]===0?null:x[0]/x[1],steps:x=>`${x[0]} / ${x[1]}`},
kinetic:{labels:["Mass (kg)","Velocity (m/s)"],formula:"KE = ½ × m × v²",unit:"J",fn:x=>0.5*x[0]*x[1]**2,steps:x=>`0.5 × ${x[0]} × ${x[1]}²`},
ohm:{labels:["Current (A)","Resistance (Ω)"],formula:"V = I × R",unit:"V",fn:x=>x[0]*x[1],steps:x=>`${x[0]} × ${x[1]}`},
frequency:{labels:["Time period (seconds)"],formula:"f = 1 / T",unit:"Hz",fn:x=>x[0]===0?null:1/x[0],steps:x=>`1 / ${x[0]}`},
wave:{labels:["Frequency (Hz)","Wavelength (m)"],formula:"v = f × λ",unit:"m/s",fn:x=>x[0]*x[1],steps:x=>`${x[0]} × ${x[1]}`},
lens:{labels:["Focal length (m)","Object distance u (m)"],formula:"1/v = 1/f + 1/u",unit:"m",fn:x=>(1/x[0]+1/x[1])===0?null:1/(1/x[0]+1/x[1]),steps:x=>`1 / (1/${x[0]} + 1/${x[1]})`}
};

function buildInputs(id,container){
const p=problems[document.getElementById(id).value];
container.innerHTML=p.labels.map((label,i)=>
`<label>${label}<input type="number" step="any" id="${container.id}Value${i}" placeholder="Enter ${label}"></label>`).join('');
}
function makeInputs(){
buildInputs('calcChoice',document.getElementById('calcInputs'));
document.getElementById('calcResult').innerHTML='';
}
function makeSolverInputs(){
buildInputs('solverChoice',document.getElementById('solverInputs'));
document.getElementById('solverResult').innerHTML='';
}
function readValues(id,container){
const p=problems[document.getElementById(id).value];
const values=p.labels.map((_,i)=>{
const el=document.getElementById(container.id+'Value'+i);
return el.value.trim()===''?NaN:Number(el.value);
});
if(values.some(x=>!Number.isFinite(x)))throw Error("Please enter all values correctly.");
return values;
}
function calculate(){
try{
const p=problems[document.getElementById('calcChoice').value];
const x=readValues('calcChoice',document.getElementById('calcInputs'));
const result=p.fn(x);
if(result===null||!Number.isFinite(result))throw Error("Invalid values. Check your inputs.");
document.getElementById('calcResult').innerHTML=`<div class="result"><b>Formula:</b> ${p.formula}<br><b>Answer:</b> ${result.toFixed(4)} ${p.unit}</div>`;
}catch(e){document.getElementById('calcResult').textContent=e.message;}
}
function solveSteps(){
try{
const p=problems[document.getElementById('solverChoice').value];
const x=readValues('solverChoice',document.getElementById('solverInputs'));
const result=p.fn(x);
if(result===null||!Number.isFinite(result))throw Error("Invalid values. Check your inputs.");
document.getElementById('solverResult').innerHTML=`<div class="result"><b>Step 1: Formula</b><br>${p.formula}<br><br><b>Step 2: Substitute values</b><br>${p.steps(x)}<br><br><b>Step 3: Calculate</b><br>${result.toFixed(4)} ${p.unit}<br><br><b>Final Answer: ${result.toFixed(4)} ${p.unit}</b></div>`;
}catch(e){document.getElementById('solverResult').textContent=e.message;}
}

function drawGraph(){
const canvas=document.getElementById('chart');
const ctx=canvas.getContext('2d');
const u=Number(document.getElementById('initialV').value);
const a=Number(document.getElementById('accel').value);
const T=Number(document.getElementById('duration').value);
const type=document.getElementById('graphType').value;
if(!Number.isFinite(u)||!Number.isFinite(a)||!Number.isInteger(T)||T<1||T>30){
document.getElementById('graphInfo').textContent="Enter valid values. Time must be 1 to 30 seconds.";
return;
}
const points=[];
for(let t=0;t<=T;t++){
let y=type==='position'?u*t+0.5*a*t*t:type==='velocity'?u+a*t:a;
points.push({x:t,y:y});
}
const min=Math.min(0,...points.map(p=>p.y));
const max=Math.max(0,...points.map(p=>p.y));
const range=Math.max(max-min,1);
const left=55,right=canvas.width-20,top=25,bottom=canvas.height-45;
const px=t=>left+t/T*(right-left);
const py=y=>bottom-(y-min)/range*(bottom-top);
ctx.clearRect(0,0,canvas.width,canvas.height);
ctx.strokeStyle='#a9b2bf';
ctx.beginPath();
ctx.moveTo(left,top);
ctx.lineTo(left,bottom);
ctx.lineTo(right,bottom);
ctx.stroke();
ctx.fillStyle='#172c4c';
ctx.font='14px Arial';
ctx.fillText('Time (s)',right-55,canvas.height-12);
ctx.save();
ctx.translate(14,canvas.height/2);
ctx.rotate(-Math.PI/2);
ctx.fillText(type==='position'?'Displacement':'Velocity / Acceleration',0,0);
ctx.restore();
ctx.strokeStyle='#39b8a5';
ctx.lineWidth=3;
ctx.beginPath();
points.forEach((p,i)=>i===0?ctx.moveTo(px(p.x),py(p.y)):ctx.lineTo(px(p.x),py(p.y)));
ctx.stroke();
document.getElementById('graphInfo').textContent='Graph generated using the selected motion equation.';
}

const unitData={
length:{m:1,km:1000,cm:0.01,mm:0.001},
speed:{"m/s":1,"km/h":1/3.6},
energy:{J:1,kJ:1000,cal:4.184},
frequency:{Hz:1,kHz:1000,MHz:1000000},
temperature:{C:1,K:1,F:1}
};
function updateUnits(){
const type=document.getElementById('unitType').value;
const keys=Object.keys(unitData[type]);
document.getElementById('fromUnit').innerHTML=keys.map(k=>`<option>${k}</option>`).join('');
document.getElementById('toUnit').innerHTML=keys.map(k=>`<option>${k}</option>`).join('');
if(keys.length>1)document.getElementById('toUnit').selectedIndex=1;
document.getElementById('unitResult').innerHTML='';
}
function convertUnit(){
const type=document.getElementById('unitType').value;
const field=document.getElementById('unitValue');
const value=Number(field.value);
const from=document.getElementById('fromUnit').value;
const to=document.getElementById('toUnit').value;
if(field.value.trim()===''||!Number.isFinite(value)){
document.getElementById('unitResult').textContent='Enter a valid number.';
return;
}
let result;
if(type==='temperature'){
const c=from==='C'?value:from==='K'?value-273.15:(value-32)*5/9;
result=to==='C'?c:to==='K'?c+273.15:c*9/5+32;
}else{
result=value*unitData[type][from]/unitData[type][to];
}
document.getElementById('unitResult').innerHTML=`<div class="result">${value} ${from} = <b>${result.toFixed(4)} ${to}</b></div>`;
}

makeInputs();
makeSolverInputs();
showFormulas();
updateUnits();
drawGraph();


