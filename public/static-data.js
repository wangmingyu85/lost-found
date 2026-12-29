/*
 * 静态部署（GitHub Pages）数据层：把前端对 /api/* 的请求改写到 Supabase REST。
 * 只在没有后端的环境生效；Vercel 上不会加载本文件。
 */
(function () {
  var SB_URL = 'https://lzpqgyvbwjfpueasixll.supabase.co';
  var SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imx6cHFneXZid2pmcHVlYXNpeGxsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjU3NTU2NzIsImV4cCI6MjA4MTMzMTY3Mn0.s6-QpQa0_QbyxL9Qh1nK5wXZj8cVL1J2wJv3E7FOHn0';
  var TABLE = SB_URL + '/rest/v1/lost_found_items';
