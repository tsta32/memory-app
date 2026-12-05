'use strict';
const token = document.getElementById('token');
const hash = document.getElementById('hash');
const status = document.getElementById('status');
const generate = document.getElementById('generate');
const hex = bytes => Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
let revision=0;
function clear() {revision++;token.value='';hash.value='';}
window.addEventListener('pagehide',clear);
generate.addEventListener('click',async()=>{
  clear();
  const current=revision;
  generate.disabled=true;
  try {
    const value=hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    if (current!==revision) return;
    token.value=value;
    hash.value=hex(new Uint8Array(digest));
    status.textContent='생성했습니다. 원본과 해시의 등록 위치를 확인하세요.';
  } catch {
    status.textContent='키를 생성할 수 없습니다. HTTPS 시험 사이트에서 다시 시도하세요.';
  } finally {
    generate.disabled=false;
  }
});
