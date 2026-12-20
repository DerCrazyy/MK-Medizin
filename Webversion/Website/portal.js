'use strict'
const field=document.querySelector('#host')
function address(value){
 let ip=value.trim().split('.')
 if(ip.length!==4||!ip.every(x=>/^(0|[1-9]\d{0,2})$/.test(x)&&+x<256))return ''
 if(+ip[0]===10||(+ip[0]===192&&+ip[1]===168)||(+ip[0]===172&&+ip[1]>=16&&+ip[1]<=31))return 'https://'+ip.join('.')+':8443/'
 return ''
}
function openDesk(){
 let link=address(field.value)
 if(!link){document.querySelector('#hint').textContent='Bitte eine gültige private IPv4-Adresse eingeben.';field.focus();return}
 location.assign(link)
}
document.querySelector('#open').onclick=openDesk
field.onkeydown=ev=>{if(ev.key==='Enter')openDesk()}
