async function openExamOptions(page){
  const gear=page.locator('#examOptions');
  await gear.waitFor({state:'visible'});
  if(await gear.getAttribute('aria-expanded')!=='true')await gear.click();
}
module.exports={openExamOptions};
