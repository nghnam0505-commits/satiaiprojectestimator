/**
 * Các file e2e dùng chung một database kiểm thử (global-setup xóa dữ liệu MỘT lần).
 * Chạy theo thứ tự sprint để dữ liệu của sprint sau không ảnh hưởng giả định của sprint trước
 * (vd. Sprint 2 kiểm tra import tạo vật tư MỚI; Sprint 3 import lại cùng file).
 */
const ORDER = ['app', 'materials', 'boq', 'estimate', 'quotation', 'ai', 'design', 'cad', 'auth', 'backup'];
const rank = (p) => {
  const name = require('node:path').basename(p).replace('.e2e-spec.ts', '');
  const i = ORDER.indexOf(name);
  return i === -1 ? ORDER.length : i;
};
module.exports = class SprintOrderSequencer {
  cacheResults() {}
  allFailedTests(tests) {
    return tests;
  }
  shard(tests) {
    return tests;
  }
  sort(tests) {
    return [...tests].sort((a, b) => rank(a.path) - rank(b.path) || a.path.localeCompare(b.path));
  }
};
