import {chromium as pw} from "playwright";
import assert from "node:assert/strict";
import {resolve} from "node:path";
import {mkdirSync} from "node:fs";
const browser=await pw.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
const context=await browser.newContext({viewport:{width:1280,height:800},deviceScaleFactor:1});
const page=await context.newPage();
const base="http://127.0.0.1:3000";
const scenes=resolve("browser-screenshots");
mkdirSync(scenes,{recursive:true});
const suffix=Date.now();
const samples=resolve(process.cwd(),"samples");
async function shot(n){await page.waitForTimeout(350);await page.screenshot({path:scenes+"/"+n+".png"});}
async function register(email){await page.goto(base);await page.getByText("Create your workspace").waitFor();await page.getByLabel("Email address").fill(email);await page.getByLabel("Password",{exact:true}).fill("demo-only-password-123");await page.getByRole("button",{name:"Create account",exact:true}).click();await page.getByText("Ask your documents.").waitFor();}
async function selectFile(button,path){const picker=page.waitForEvent("filechooser");await button.click();await (await picker).setFiles(path);}
async function ask(q){await page.getByLabel("Ask a question").fill(q);await page.getByRole("button",{name:"Send question"}).click();await page.getByText(q,{exact:true}).waitFor();await page.locator(".message-pair").last().locator(".answer-text").waitFor();}
try{
 await page.goto(base);await page.getByText("Create your workspace").waitFor();await shot("01-register");
 await register("demo-"+suffix+"@example.test");await shot("02-workspace");
 await selectFile(page.getByRole("button",{name:"Upload document"}),samples+"/employee-policy-v1.pdf");
 await page.getByText("Document indexed and ready.").waitFor();await shot("03-upload");
 await ask("What is the annual leave allowance?");
 assert.match(await page.locator(".answer-text").last().innerText(),/24 days/);
 await page.locator(".source-toggle").last().click();await page.locator(".source-quote").last().waitFor();await shot("04-citation");
 await ask("What is the notice period?");
 assert.match(await page.locator(".answer-text").last().innerText(),/30 calendar days/);
 await page.locator(".source-toggle").last().click();await shot("05-page-two");
 await selectFile(page.getByRole("button",{name:"Replace employee-policy-v1.pdf"}),samples+"/employee-policy-v2.pdf");
 await page.getByText("Version replaced. Previous passages removed.").waitFor();
 await ask("What is the annual leave allowance?");
 assert.match(await page.locator(".answer-text").last().innerText(),/28 days/);
 await page.locator(".source-toggle").last().click();await shot("06-version");
 await ask("What is the quantum entanglement wavelength?");
 assert.match(await page.locator(".answer-text").last().innerText(),/couldn't find enough reliable evidence/);await shot("07-refusal");
 await page.getByRole("button",{name:"Delete employee-policy-v2.pdf"}).click();
 await page.getByRole("button",{name:"Delete permanently"}).click();
 await page.getByText("Document and indexed passages deleted.").waitFor();await shot("08-delete");
 // Re-add a document then prove another account has no visibility.
 await selectFile(page.getByRole("button",{name:"Upload document"}),samples+"/employee-policy-v1.pdf");
 await page.getByText("Document indexed and ready.").waitFor();
 await page.getByRole("button",{name:"Sign out"}).click();
 await page.getByText("Create your workspace").waitFor();
 await register("second-user-"+suffix+"@example.test");
 assert.equal(await page.locator(".doc-item").count(),0);
 await shot("09-isolation");
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);await shot("mobile");
 console.log("BROWSER UI PASS: register, upload, cite, page-2 answer, replace, refusal, delete, sign out and independent empty account.");
}finally{await browser.close()}
