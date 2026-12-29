/* Abre una pestaña de la barra. Plugins, copia de seguridad y ajustes están plegados en «Más». */
module.exports = async (page, id) => {
  const tab = page.locator(id);
  if(!(await tab.isVisible())) await page.locator('#tabMore').click();
  await tab.click();
};
