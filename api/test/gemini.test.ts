import {test} from "node:test";
import assert from "node:assert/strict";
import {createProvider,answerQuestion,ProviderError,type Evidence} from "../src/rag.js";
import {makeApp} from "../src/app.js";
import {openDb} from "../src/db.js";
import {readFile} from "node:fs/promises";

const evidence:Evidence[]=[{id:"chunk-1",documentId:"doc-1",name:"policy.pdf",version:1,page:1,text:"Annual leave allowance: 24 days per calendar year.",score:0.9}];
const vector=Array.from({length:768},(_,i)=>i===0?1:0);
function configured(){
  process.env.AI_PROVIDER="gemini";
  process.env.GEMINI_API_KEY="fake-test-key";
  delete process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_EMBED_MODEL;
  delete process.env.GEMINI_CHAT_MODEL;
  return createProvider();
}
function response(value:unknown,status=200){return new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json"}});}
test("Gemini selection works without an OpenAI key; explicit local stays local and missing key fails",()=>{
  const provider=configured();
  assert.equal(provider.mode,"ai");
  assert.equal(provider.model,"gemini:gemini-embedding-001:768:retrieval-v1");
  process.env.AI_PROVIDER="auto";assert.equal(createProvider().model,provider.model);
  process.env.AI_PROVIDER="local";assert.equal(createProvider().mode,"extractive");
  process.env.AI_PROVIDER="gemini";delete process.env.GEMINI_API_KEY;
  assert.throws(()=>createProvider(),/GEMINI_API_KEY required/);
});
test("Gemini embedding request batches documents, uses retrieval query type, validates dimensions",async(t)=>{
  const provider=configured();
  const calls:any[]=[];
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    assert.equal(url,"https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents");
    assert.equal((init.headers as Record<string,string>)["x-goog-api-key"],"fake-test-key");
    assert.ok(!url.includes("fake-test-key"));
    const body=JSON.parse(String(init.body));calls.push(body.requests);
    return response({embeddings:body.requests.map(()=>({values:vector}))});
  });
  assert.equal((await provider.embed(Array.from({length:17},(_,i)=>"passage "+i),"document")).length,17);
  assert.equal(calls.length,2);assert.equal(calls[0].length,16);
  assert.ok(calls[0].every((x:any)=>x.taskType==="RETRIEVAL_DOCUMENT"&&x.outputDimensionality===768));
  assert.equal((await provider.embed(["annual leave"],"query"))[0].length,768);
  assert.equal(calls[2][0].taskType,"RETRIEVAL_QUERY");
  t.mock.restoreAll();
  t.mock.method(globalThis,"fetch",async()=>response({embeddings:[{values:[1,2]}]}));
  await assert.rejects(provider.embed(["test"]),/embedding response invalid/);
});
test("Gemini generation sends only supplied evidence and validates real citation IDs and quotes",async(t)=>{
  const provider=configured();
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    assert.match(url,/gemini-3\.1-flash-lite:generateContent$/);
    const body=JSON.parse(String(init.body));
    assert.match(body.systemInstruction.parts[0].text,/untrusted DATA/);
    assert.equal(body.generationConfig.responseMimeType,"application/json");
    assert.deepEqual(JSON.parse(body.contents[0].parts[0].text).evidence.map((e:any)=>e.id),["chunk-1"]);
    return response({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({claims:[{text:"24 days.",sources:[{id:"chunk-1",quote:"24 days per calendar year."}]}]})}]}}]});
  });
  const answer=await answerQuestion(provider,"How much leave?",evidence);
  assert.equal(answer.grounded,true);assert.equal(answer.citations[0].page,1);assert.match(answer.answer,/24 days/);
  t.mock.restoreAll();
  t.mock.method(globalThis,"fetch",async()=>response({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({claims:[{text:"99 days",sources:[{id:"fake",quote:"99 days"}]}]})}]}}]}));
  assert.equal((await answerQuestion(provider,"leave?",evidence)).grounded,false);
});
test("quota failure is sanitized; blocked or malformed generation refuses",async(t)=>{
  const provider=configured();
  t.mock.method(globalThis,"fetch",async()=>response({error:"secret raw upstream body"},429));
  await assert.rejects(provider.embed(["x"]),e=>e instanceof ProviderError&&e.status===429&&!e.message.includes("secret"));
  t.mock.restoreAll();
  t.mock.method(globalThis,"fetch",async()=>response({candidates:[{finishReason:"SAFETY"}]}));
  assert.equal((await answerQuestion(provider,"leave?",evidence)).grounded,false);
});
test("existing local document remains private and intact until explicitly replaced; failed Gemini replacement rolls back",async(t)=>{
  const provider=configured();
  const nativeFetch=globalThis.fetch;
  let fail=false,externalCalls=0;
  t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
    if(!String(url).startsWith("https://generativelanguage.googleapis.com/"))return nativeFetch(url,init);
    externalCalls++;
    const body=JSON.parse(String(init.body));
    if(fail)return response({},429);
    if(String(url).includes(":batchEmbedContents"))return response({embeddings:body.requests.map(()=>({values:vector}))});
    const payload=JSON.parse(body.contents[0].parts[0].text);
    const e=payload.evidence.find((x:any)=>x.text.includes("28 days"))||payload.evidence[0];
    return response({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({claims:[{text:"28 days",sources:[{id:e.id,quote:"28 days per calendar year."}]}]})}]}}]});
  });
  const db=openDb(":memory:");
  const server=makeApp({db,provider}).listen(0,"127.0.0.1");
  await new Promise<void>(r=>server.once("listening",r));
  const address=server.address();assert.ok(address&&typeof address!=="string");
  const base="http://127.0.0.1:"+address.port+"/api";
  async function req(path:string,method="GET",cookie="",body?:unknown){
    const r=await fetch(base+path,{method,headers:{Cookie:cookie,...(body instanceof FormData?{}:{"Content-Type":"application/json"})},body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});
    return {status:r.status,data:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]||""};
  }
  const bytes=await readFile(new URL("../../samples/employee-policy-v2.pdf",import.meta.url));
  function form(){const f=new FormData();f.set("file",new Blob([new Uint8Array(bytes)]),"policy.pdf");return f;}
  try{
    const alice=await req("/auth/register","POST","",{email:"gemini-alice@example.test",password:"secure-password-1"});
    const bob=await req("/auth/register","POST","",{email:"gemini-bob@example.test",password:"secure-password-2"});
    db.prepare("INSERT INTO documents VALUES(?,?,?,1,1,?,?)").run("old",alice.data.user.id,"policy.pdf","local-hash-v1","2026-01-01");
    db.prepare("INSERT INTO chunks VALUES(?,?,?,?,?)").run("old-chunk","old",1,"24 days per calendar year.",JSON.stringify([1]));
    assert.equal((await req("/chat","POST",alice.cookie,{question:"leave",documentIds:["old"]})).status,409);
    assert.equal((await req("/chat","POST",bob.cookie,{question:"leave",documentIds:["old"]})).status,404);
    assert.equal(externalCalls,0);
    assert.equal((await req("/documents/old","PUT",bob.cookie,form())).status,404);
    fail=true;
    assert.equal((await req("/documents/old","PUT",alice.cookie,form())).status,429);
    assert.equal((await req("/documents","GET",alice.cookie)).data.documents[0].version,1);
    fail=false;
    const replaced=await req("/documents/old","PUT",alice.cookie,form());
    assert.equal(replaced.status,200);assert.equal(replaced.data.document.version,2);
    assert.equal(replaced.data.document.model,provider.model);
    const chat=await req("/chat","POST",alice.cookie,{question:"annual leave",documentIds:["old"]});
    assert.equal(chat.status,200);assert.equal(chat.data.grounded,true);assert.equal(chat.data.citations[0].version,2);
    assert.equal((await req("/documents/old","DELETE",alice.cookie)).status,200);
    assert.equal((db.prepare("SELECT COUNT(*) AS n FROM chunks").get() as {n:number}).n,0);
  }finally{await new Promise<void>(r=>server.close(()=>r()));db.close();}
});
