"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { randomUUID, createHmac } = require("node:crypto");
const { identificar, servico } = require("../servidor/pedidos.cjs");
const { criarServidor } = require("../servidor/http.cjs");
const { tichupay, supabase } = require("../servidor/integracoes.cjs");

async function preparar(t) {
  const senha = "Bearer " + randomUUID();
  const id = identificar(senha).replace(/^natal-/, "conf-");
  const segredo = randomUUID();
  const row = { id, total_centavos:100, status:"pending", pix_id:null, autorizar_ate:new Date(Date.now()+60000).toISOString() };
  const tx = { id: randomUUID(), amount:1, external_id:id, status:"pending", fee:0.05, net_amount:0.95,
    pix_copia_cola:"teste", expires_at:new Date(Date.now()+1800000).toISOString(), payer_name:"privado" };
  const pedidos = [];
  let eventos = 0;
  const gateway = tichupay("local", async (url, o) => {
    if (o.method === "POST") pedidos.push(JSON.parse(o.body));
    return Response.json(o.method === "POST" ? {success:true,transaction:tx} : tx);
  });
  const banco = supabase("https://local.supabase.co","sb_secret_teste",async (url,o) => {
    const {pathname, searchParams:q} = new URL(url);
    assert.equal(pathname,"/rest/v1/verificacao_pix_natal");
    assert.notEqual(o.method,"POST");
    if (q.get("id") !== "eq."+id) return Response.json([]);
    if (o.method === "PATCH") {
      const dados=JSON.parse(o.body);
      if (dados.webhook_em) {
        assert.equal(q.get("webhook_em"),"is.null");
        eventos++;
      }
      Object.assign(row,dados);
    }
    return Response.json([row]);
  }, { verificacao:true });
  const verificacao = servico({banco,gateway,verificacao:true});
  const app = criarServidor({ origem:"https://loja.invalid", segredo, pedidos:{}, verificacao });
  app.listen(0,"127.0.0.1");
  await once(app,"listening");
  t.after(()=>app.close());
  const base="http://127.0.0.1:"+app.address().port;
  const req=(method="GET", auth=senha, body)=>fetch(base+"/api/verificacao",{method,headers:{authorization:auth},body});
  const evento=async (valor=1, chave=segredo)=>{
    const body=JSON.stringify({event:"payment.confirmed", external_id:id,transaction_id:tx.id,amount:valor,status:"paid"});
    const s=Math.floor(Date.now()/1000);
    const mac=createHmac("sha256",chave).update(s+"."+body).digest("hex");
    return fetch(base+"/webhooks/tichupay",{method:"POST",headers:{"content-type":"application/json","x-webhook-signature":"t="+s+",v1="+mac},body});
  };
  return {req,tx,pedidos,row,evento,base,eventos:()=>eventos};
}

test("Link reservado, prazo e valor fixos. Nenhuma criação por GET ou na loja",async t=>{
  const {req,pedidos,row,base}=await preparar(t);
  assert.equal((await fetch(base+"/healthz").then(r=>r.json())).pixAtivo,false);
  assert.equal((await fetch(base+"/api/pix",{method:"POST", headers:{origin:"https://loja.invalid"}})).status,503);
  assert.equal((await req("POST","Bearer "+randomUUID())).status,404);
  assert.equal((await req("POST","")).status,401);
  assert.equal((await req("POST",undefined,'{"amount":1}')).status,400);
  assert.deepEqual(await (await req()).json(),{status:"ready",total:100});
  row.total_centavos=99;
  assert.equal((await req("POST")).status,404);
  row.total_centavos=100;
  row.autorizar_ate=new Date(0).toISOString();
  assert.equal((await req("POST")).status,410);
  assert.equal(pedidos.length,0);
});

test("Pix real isolado de R$ 1 usa um external_id e não revela dados do pagador", async t=>{
  const {req,pedidos,tx,evento,row,eventos}=await preparar(t);
  const a=await (await req("POST")).json();
  const b=await (await req("POST")).json();
  assert.equal(a.total,100);
  assert.equal(a.taxa,5);
  assert.equal(a.liquido,95);
  assert.equal(a.codigo,"teste");
  assert.deepEqual(b,a);
  assert.equal(pedidos.length,1);
  assert.equal(pedidos[0].amount,1);
  assert.equal(pedidos[0].external_id,row.id);
  assert.equal(pedidos[0].reuse_pending,false);
  assert.equal(JSON.stringify(a).includes("privado"),false);
  assert.equal((await evento(1,"errado")).status,401);
  assert.equal((await evento(2)).status,422);
  assert.equal((await evento()).status,503);
  tx.status="paid";
  assert.equal((await evento()).status,200);
  assert.equal((await evento()).status,200);
  const pago=await (await req("POST")).json();
  assert.equal(pago.status,"paid");
  assert.equal(pago.webhook,true);
  assert.equal(pago.codigo,undefined);
  assert.equal(eventos(),1);
  assert.equal(pedidos.length,1);
});

test("Consulta e webhook podem chegar em qualquer ordem e sem nova cobrança",async t=>{
  const {req,tx,evento,pedidos}=await preparar(t);
  await req("POST");
  tx.status="paid";
  const pago=await (await req()).json();
  assert.equal(pago.status,"paid");
  assert.equal(pago.webhook,false);
  await evento();
  assert.equal((await (await req()).json()).webhook,true);
  assert.equal(pedidos.length,1);
});
