'use strict';
document.addEventListener('DOMContentLoaded',async()=>{
 const menu=document.getElementById('tmv3-menu-toggle');
 if(menu)menu.addEventListener('click',()=>{
   window.parent.document.querySelector('.admin-sidebar [aria-current="page"]')?.focus();
 });
 await attendreSession();
 const user=window.utilisateurCourant;
 if(!user||user.role!=='admin')return;
 document.getElementById('tmv3-footer-year').textContent=String(new Date().getFullYear());
 document.getElementById('tmv3-unread-open').addEventListener('click',()=>{
   document.getElementById('tmv3-tab-admin-mail').click();
   document.querySelector('#tmv6-admin-mail .tm-folder[data-folder="inbox"]')?.click();
 });
 try{
   const counts=await requeteAPI('/api/admin/taskly-mail-v10/counts');
   const badge=document.getElementById('tmv3-mail-unread');
   badge.textContent=String(counts.unread);badge.hidden=counts.unread===0;
 }catch{ /* No synthetic notification count when unavailable. */ }
 try{
   const data=await requeteAPI('/api/admin/taskly-mail-v10/activity');
   document.getElementById('tmv3-active-users').textContent=String(data.activeUsers);
 }catch{
   document.getElementById('tmv3-active-users').textContent='—';
 }
});
