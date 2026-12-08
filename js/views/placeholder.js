// 아직 만들지 않은 뷰에 임시 화면을 채운다.
// 실제 뷰를 만들면 그 파일에서 App.register 를 다시 부르고, 아래 목록에서 그 id 를 빼면 된다.
['day', 'live', 'main', 'flow', 'adr', 'lock', 'subs', 'val', 'ls', 'exp'].forEach(id => {
  App.register(id, {
    mount(el) {
      const v = App.VIEWS.find(x => x.id === id);
      el.innerHTML = `<div class="card placeholder"><b>${v.name}</b>준비 중입니다.</div>`;
    },
  });
});
