import {test,expect} from '@playwright/test';
test('local release keeps REAL ASL unavailable while browser speech remains selectable',async({page})=>{
 await page.goto('/?lab=testing');await page.getByRole('radio').nth(1).check();
 const mode=page.getByLabel('Interpretation mode');
 await expect(mode).toHaveValue('MOCK');
 await expect(mode.locator('option[value="REAL"]')).toHaveJSProperty('disabled',true);
 await expect(mode.locator('option[value="REAL_GPU"]')).toHaveJSProperty('disabled',true);
 const status=await page.request.get('/api/b01/health');expect(status.status()).toBe(404);
 await page.getByRole('radio').nth(3).check();
 await expect(page.getByRole('combobox',{name:'Speech recognition mode'}).locator('option[value="REAL"]')).toBeEnabled();
 const missing=await page.locator('img').evaluateAll(images=>images.filter(x=>x.complete&&x.naturalWidth===0).map(x=>x.src));expect(missing).toEqual([]);
});
