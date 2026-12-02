/**
 * public/js/panels/share.js
 * ------------------------------------------------------------
 * 냉장고 공유 패널 (룸메이트·셰어하우스)  [확장: 역할 기반 권한]
 *  - 내가 속한 냉장고 목록 (주인 / 멤버 표시)
 *  - 새 냉장고 만들기, 이름 바꾸기(주인), 삭제(주인), 나가기(멤버)
 *  - 멤버 목록, 이메일로 초대(주인), 내보내기(주인)
 *
 * 화면에서 버튼을 숨기는 것은 편의일 뿐이고, 실제 권한 검사는 서버가 한다.
 * (멤버가 fetch 로 직접 초대 API 를 불러도 서버가 403 을 돌려준다)
 */
import { api } from '../api.js';
import { el, clear, toast, showError, confirmDialog } from '../dom.js';
import { t } from '../i18n.js';
import { state, setFridge, refresh } from '../state.js';

export function render(body) {
  let selectedId = state.fridgeId;
  const listEl = el('div', { class: 'fridge-cards' });
  const membersEl = el('section', { class: 'members' });
  const createInput = el('input', { name: 'name', maxlength: 20, placeholder: t('share.create.ph') });
  const createError = el('p', { class: 'form-error', role: 'alert' });
  const createForm = el('form', { class: 'inline-form', novalidate: true }, [
    createInput, el('button', { type: 'submit', class: 'btn-primary', text: t('share.create') }),
  ]);

  body.append(
    el('p', { class: 'hint', text: t('share.hint') }),
    el('h3', { text: t('share.mine') }),
    listEl,
    createForm, createError,
    membersEl,
  );

  /* ---------- 냉장고 카드 목록 ---------- */
  async function loadFridges() {
    await refresh(); // state.fridges 최신화
    clear(listEl);
    if (!state.fridges.some((f) => f.id === selectedId)) selectedId = state.fridgeId;

    for (const f of state.fridges) {
      const isOwner = f.role === 'owner';
      const nameNode = el('strong', { class: 'fc-name', text: f.name });
      const card = el('article', { class: `fridge-card${f.id === selectedId ? ' selected' : ''}` }, [
        el('div', { class: 'fc-top' }, [
          nameNode,
          el('span', { class: `badge ${isOwner ? 'owner' : 'member'}`, text: t(`share.role.${f.role}`) }),
          f.id === state.fridgeId ? el('span', { class: 'badge current', text: t('share.current') }) : null,
        ]),
        el('p', { class: 'fc-meta', text: `${t('share.meta', { m: f.member_count, i: f.item_count })}${isOwner ? '' : `, ${t('share.ownerName', { name: f.owner_name })}`}` }),
      ]);

      const actions = el('div', { class: 'fc-actions' }, [
        f.id !== state.fridgeId ? el('button', { type: 'button', class: 'btn-soft', text: t('share.open'),
          onclick: async () => { setFridge(f.id); selectedId = f.id; await loadAll(); } }) : null,
        el('button', { type: 'button', class: 'btn-quiet', text: t('share.manage'),
          onclick: () => { selectedId = f.id; loadAll(); } }),
        isOwner ? el('button', { type: 'button', class: 'btn-quiet', text: t('share.rename'), onclick: () => startRename(card, nameNode, f) }) : null,
        isOwner ? el('button', { type: 'button', class: 'btn-quiet danger', text: t('share.delete'),
          onclick: async () => {
            if (!(await confirmDialog(t('confirm.deleteFridge', { name: f.name }), t('share.delete')))) return;
            try { toast((await api('DELETE', `/api/fridges/${f.id}`)).message); await loadAll(); } catch (err) { showError(err); }
          } }) : null,
        !isOwner ? el('button', { type: 'button', class: 'btn-quiet danger', text: t('share.leave'),
          onclick: async () => {
            if (!(await confirmDialog(t('confirm.leave', { name: f.name }), t('share.leave')))) return;
            try { toast((await api('DELETE', `/api/fridges/${f.id}/members/${state.user.id}`)).message); await loadAll(); } catch (err) { showError(err); }
          } }) : null,
      ]);
      card.append(actions);
      listEl.append(card);
    }
  }

  /** 이름 바꾸기: 카드 안에서 입력칸으로 전환 */
  function startRename(card, nameNode, fridge) {
    const input = el('input', { value: fridge.name, maxlength: 20, 'aria-label': t('share.rename') });
    const err = el('p', { class: 'form-error', role: 'alert' });
    const form = el('form', { class: 'inline-form rename' }, [input, el('button', { type: 'submit', class: 'btn-primary', text: t('share.rename.save') })]);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { toast((await api('PUT', `/api/fridges/${fridge.id}`, { name: input.value })).message); await loadAll(); } catch (error) { err.textContent = error.message; }
    });
    nameNode.replaceWith(form);
    card.append(err);
    input.focus();
  }

  /* ---------- 멤버 목록 ---------- */
  async function loadMembers() {
    clear(membersEl);
    const fridge = state.fridges.find((f) => f.id === selectedId);
    if (!fridge) return;
    let data;
    try { data = await api('GET', `/api/fridges/${fridge.id}/members`); } catch (err) { showError(err); return; }
    const isOwner = data.role === 'owner';

    membersEl.append(el('h3', { text: t('share.members', { name: fridge.name }) }));
    membersEl.append(el('ul', { class: 'member-list' }, data.members.map((m) => el('li', {}, [
      el('span', { class: 'avatar', 'aria-hidden': 'true', text: m.name.slice(0, 1) }),
      el('span', { class: 'm-name', text: m.name }),
      el('span', { class: 'm-email', text: m.email }),
      el('span', { class: `badge ${m.role}`, text: t(`share.role.${m.role}`) }),
      isOwner && m.role !== 'owner' ? el('button', { type: 'button', class: 'btn-quiet danger', text: t('share.remove'),
        onclick: async () => {
          if (!(await confirmDialog(t('confirm.remove', { name: m.name }), t('share.remove')))) return;
          try { toast((await api('DELETE', `/api/fridges/${fridge.id}/members/${m.id}`)).message); await loadAll(); } catch (err) { showError(err); }
        } }) : null,
    ]))));

    if (isOwner) {
      const emailInput = el('input', { type: 'email', name: 'email', maxlength: 100, placeholder: t('share.invite.ph') });
      const err = el('p', { class: 'form-error', role: 'alert' });
      const form = el('form', { class: 'inline-form', novalidate: true }, [emailInput, el('button', { type: 'submit', class: 'btn-primary', text: t('share.invite') })]);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        err.textContent = '';
        try {
          toast((await api('POST', `/api/fridges/${fridge.id}/members`, { email: emailInput.value })).message);
          await loadAll();
        } catch (error) {
          err.textContent = error.message; // 404 가입자 없음 / 409 이미 멤버 / 400 이메일 형식
        }
      });
      membersEl.append(form, err);
    } else {
      membersEl.append(el('p', { class: 'hint', text: t('share.ownerOnly') }));
    }
  }

  async function loadAll() {
    try {
      await loadFridges();
      await loadMembers();
    } catch (err) { showError(err); }
  }

  createForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    createError.textContent = '';
    try {
      const data = await api('POST', '/api/fridges', { name: createInput.value });
      toast(data.message);
      createForm.reset();
      selectedId = data.fridge.id;
      await loadAll();
    } catch (err) {
      createError.textContent = err.message; // 400 이름 없음 / 409 같은 이름
    }
  });

  loadAll();
}
