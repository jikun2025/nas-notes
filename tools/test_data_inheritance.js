#!/usr/bin/env node
/**
 * 数据继承专项回归：确保「空内容覆盖非空内容」在任何路径下都被阻断。
 * 背景：2026-12-28 事故——客户端解密失败后把空内容推上服务端，
 * 把 8 条便签批量抹成空白。本测试固化三层防护：
 *   1. queueUpsert：plainCache 无明文 → 拒绝入队（app.js 源码断言）
 *   2. selectNote/handleEdit/flushRich：无明文 → 不写入、不保存（源码断言）
 *   3. 服务端 PUT：空密文覆盖非空 → 409 拦截（is_empty_payload + allow_empty）
 * 全部为静态断言 + 本地加密往返验证，不依赖 NAS 在线。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const appSrc = fs.readFileSync(path.join(ROOT, 'static', 'app.js'), 'utf8');
const serverSrc = fs.readFileSync(path.join(ROOT, 'server.py'), 'utf8');

let pass = 0;
function ok(name, cond) {
  assert.ok(cond, name);
  console.log('  PASS ' + name);
  pass += 1;
}

console.log('=== 客户端：空内容上行硬阻断 ===');

// 1) queueUpsert 必须有「无明文拒绝」保护
ok('queueUpsert 有 plainCache 空值保护',
  /queueUpsert blocked: no plain in cache/.test(appSrc) &&
  /const plain = plainCache\.get\(note\.id\);/.test(appSrc));
ok('queueUpsert 不再用 || 空对象兜底',
  !/plainCache\.get\(note\.id\) \|\| \{\s*title: ''/.test(appSrc));

// 2) selectNote 对解密失败便签阻断
ok('selectNote 阻断解密失败便签',
  /decryptFailures\.includes\(id\)/.test(appSrc) &&
  /已阻止编辑以避免覆盖数据/.test(appSrc));

// 3) handleEdit 无明文保护
ok('handleEdit 无明文时不写 plainCache',
  /handleEdit blocked: no plain for/.test(appSrc));

// 4) flushRich 无明文保护
ok('flushRich 无明文时不回写',
  /无明文（解密失败\/未解密）绝不回写，防覆盖/.test(appSrc));

// 5) rebuildPlainCache 记录失败清单，afterUnlock 失败即停自动同步
ok('rebuildPlainCache 记录 decryptFailures',
  /decryptFailures = \[\];/.test(appSrc) && /decryptFailures\.push\(note\.id\)/.test(appSrc));
ok('afterUnlock 解密失败暂停自动同步',
  /自动同步已暂停/.test(appSrc) && /if \(failed > 0\)/.test(appSrc));
ok('lockApp 重置 decryptFailures',
  /decryptFailures = \[\];/.test(appSrc));

console.log('=== 服务端：空覆盖护栏 ===');

ok('is_empty_payload 函数存在',
  /def is_empty_payload\(/.test(serverSrc));
ok('PUT 空覆盖拦截（新空 + 现存非空）',
  /is_empty_payload\(iv, ciphertext\)/.test(serverSrc) &&
  /blocked.*empty_overwrite/.test(serverSrc));
ok('allow_empty 显式授权通道存在',
  /allow_empty/.test(serverSrc));
ok('空判定阈值 160 字节',
  /len\(raw\) - 16 <= 160/.test(serverSrc));

console.log('=== 服务端：修订历史（误覆盖可还原）===');

ok('note_revisions 表定义存在',
  /CREATE TABLE IF NOT EXISTS note_revisions/.test(serverSrc));
ok('PUT 覆盖前存档旧版本',
  /INSERT INTO note_revisions/.test(serverSrc));
ok('DELETE 删除前存档旧版本',
  /note_revisions/.test(serverSrc) &&
  /删除前同样存档旧版本/.test(serverSrc));
ok('历史保留上限 50 版',
  /LIMIT 50/.test(serverSrc));
ok('历史查询接口 /api/notes/<id>/history 存在',
  /\/history/.test(serverSrc) && /revisions/.test(serverSrc));

console.log('=== 加密往返：空判定与真实密文一致 ===');
// 用 node 内置 crypto 验证空/非空 JSON 加密后长度与判定阈值吻合
const crypto = require('crypto');
function seal(obj) {
  const iv = crypto.randomBytes(12);
  const key = crypto.randomBytes(32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([ct, tag]).toString('base64');
}
function isEmptyPayload(b64) {
  try {
    const raw = Buffer.from(b64, 'base64');
    return raw.length - 16 <= 160;
  } catch (e) { return false; }
}
const empty = seal({ title: '', body: '', body_format: 'md', folder: '', attachments: [] });
const nonEmpty = seal({
  title: '银行卡信息',
  body: '广发信用卡：6258 1017 4719 5545 有效期02/33 安全码：456\n\n' +
        '工商银行：6222 0232 0112 3456 789 开户行：广州天河支行\n' +
        '备注：每月 5 号还款，额度 5 万，年费刷 6 次免。',
  body_format: 'md', folder: '财务', attachments: []
});
ok('空便签密文判定为空', isEmptyPayload(empty) === true);
ok('非空便签密文判定为非空', isEmptyPayload(nonEmpty) === false);
ok('空便签密文长度 < 160+16（阈值余量充足）', Buffer.from(empty, 'base64').length - 16 < 160);

console.log('\n数据继承专项测试：%d pass', pass);