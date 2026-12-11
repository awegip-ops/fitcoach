export const $ = (id) => document.getElementById(id);

// 사용자가 입력한 이름은 항상 textContent로 넣는다.
export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text, className, onClick) {
  const node = el('button', text, className);
  node.type = 'button';
  node.onclick = onClick;
  return node;
}

export function option(value, text) {
  const node = el('option', text);
  node.value = value;
  return node;
}
