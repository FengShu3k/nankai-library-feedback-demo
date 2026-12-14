"use strict";

function withoutSections(html, names) {
  for (const name of names) {
    const block = new RegExp("<!-- " + name + ":start -->[\\s\\S]*?<!-- " + name + ":end -->");
    html = html.replace(block, "");
  }
  return html;
}

function staffPage(template, { storage, readerUrl, invitation = "", head, scripts }) {
  return withoutSections(template, ["reader-nav", "reader-content", "reader-hero"])
    .replace("</head>", () => head + "\n</head>")
    .replace("<!-- dashboard-script -->", () => scripts)
    .replace("<!-- phone-invitation -->", () => invitation)
    .replace('data-storage="memory"', 'data-storage="' + storage + '" data-reader-url="' + readerUrl + '"')
    .replace("<title>读者反馈", "<title>馆员工作台")
    .replace(">读者反馈</h1>", ">馆员工作台</h1>")
    .replace('<span aria-current="page">读者反馈</span>', '<span aria-current="page">馆员工作台</span>')
    .replace('class="hero-staff" hidden', 'class="hero-staff"')
    .replace("跳到读者反馈", "跳到馆员工作台")
    .replace('id="view-staff" aria-labelledby="staff-heading" hidden', 'id="view-staff" aria-labelledby="staff-heading"');
}

module.exports = { staffPage, withoutSections };
