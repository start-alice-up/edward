/* Microsoft Clarity 연결.
   CLARITY_ID 에 Clarity 프로젝트 ID 를 넣으면 켜진다. 비어 있으면 아무것도 하지 않는다.
   ID 는 clarity.microsoft.com → 프로젝트 → 설정 → 개요 의 "프로젝트 ID" (영문·숫자 10자 안팎). */
(function () {
  var CLARITY_ID = 'zubc2vgg81';

  // 내 PC 에서 띄운 화면은 기록하지 않는다
  var host = location.hostname;
  var local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '';
  if (!CLARITY_ID || local) return;

  (function (c, l, a, r, i, t, y) {
    c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
    t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
    y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
  })(window, document, 'clarity', 'script', CLARITY_ID);

  // 주소가 #탭 으로만 바뀌는 사이트라, 어느 탭을 봤는지 태그로 남긴다
  function tab() {
    var name = (location.hash || '#home').slice(1).split(/[/?]/)[0] || 'home';
    window.clarity('set', 'tab', name);
  }
  tab();
  window.addEventListener('hashchange', tab);
})();
