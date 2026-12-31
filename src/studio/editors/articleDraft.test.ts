import {describe,it,expect} from 'vitest'
import {normalizeArticleDraft,normalizeArticleText,createArticleVersion,restoreArticleVersion,renderArticleFragment,renderArticleBody,exportArticleHtml,exportArticleMarkdown} from './articleDraft'
describe('P1 article layout and draft',()=>{
  it('validates layout and bounds imported drafts',()=>{
    const d=normalizeArticleDraft({title:'x'.repeat(400),content:'hello',theme:'__proto__',fontSize:42,lineHeight:'1.7',align:'justify',versions:[null,{}]})
    expect(d.title).toHaveLength(300);expect(d.theme).toBe('clean');expect(d.fontSize).toBe(16);expect(d.lineHeight).toBe(1.7);expect(d.align).toBe('justify');expect(d.versions).toEqual([])
  })
  it('generates inline styled HTML using draft theme and formatting',()=>{
    const d=normalizeArticleText({title:'测试标题',author:'作者',content:'## 小节\n**重点**\n> 引用\n- 一\n- 二\n---\n1. 三',theme:'ocean',fontSize:18,lineHeight:2.1,align:'justify',footer:'结束'})
    const html=exportArticleHtml(d)
    expect(html).toContain('<!doctype html>');expect(html).toContain('font-size:18px;line-height:2.1');expect(html).toContain('#235af9');expect(html).toContain('text-align:justify')
    expect(html).toContain('>小节</h3>');expect(html).toContain('>重点</strong>');expect(html).toContain('</blockquote>');expect(html).toContain('</ul>');expect(html).toContain('</ol>');expect(html).toContain('结束')
  })
  it('prevents injection, external resource loading and unsafe CSS',()=>{
    const d=normalizeArticleText({title:'</title><svg onload=alert(1)>',content:'<script>alert(1)</script>\n![外部](https://example.test/pixel)\n[危险](javascript:alert)\n**<img src=x onerror=alert(1)>**',theme:'<style>',fontSize:'16;"><script>'})
    const fragment=renderArticleFragment(d),html=exportArticleHtml(d)
    expect(fragment).toContain('&lt;script&gt;');expect(fragment).toContain('[图片：外部]')
    expect(fragment).not.toMatch(/<script|<svg|<img|<a\s|<[^>]+\s(?:src|href)=/i)
    expect(html).not.toContain('<svg');expect(html).toContain('&lt;/title&gt;')
  })
  it('handles code markup, quotes and escaped symbols',()=>{
    const html=renderArticleBody('普通 & 文字\n'+String.fromCharCode(96)+'a<b'+String.fromCharCode(96)+'\n'+String.fromCharCode(96).repeat(3)+'\n<b>&\n'+String.fromCharCode(96).repeat(3),'paper')
    expect(html).toContain('普通 &amp; 文字');expect(html).toContain('a&lt;b</code>');expect(html).toContain('&lt;b&gt;&amp;</code></pre>')
  })
  it('persists snapshots through JSON roundtrip, restore retains theme and content',()=>{
    let d=normalizeArticleDraft({title:'v1',content:'第一版',theme:'paper'})
    d=createArticleVersion(d,'first','2026-12-31T04:00:00Z');d={...d,title:'第二版',content:'改变',theme:'ink'}
    const reloaded=normalizeArticleDraft(JSON.parse(JSON.stringify(d)))
    const restored=restoreArticleVersion(reloaded,'first','2026-12-31T04:01:00Z')
    expect(restored.title).toBe('v1');expect(restored.content).toBe('第一版');expect(restored.theme).toBe('paper');expect(restored.versions).toHaveLength(1)
  })
  it('bounds stored history to 12 and does not modify a missing version',()=>{
    let d=normalizeArticleDraft({title:'初版'})
    for(let i=0;i<20;i++)d=createArticleVersion(d,String(i),'2026-12-31T04:00:00Z')
    expect(d.versions).toHaveLength(12);expect(d.versions[0].id).toBe('19');expect(restoreArticleVersion(d,'missing','x')).toBe(d)
  })
  it('exports editable plain markdown retaining metadata and body',()=>{
    const d=normalizeArticleText({eyebrow:'栏目',title:'题名',author:'作者',content:'**内容**',footer:'落款'})
    expect(exportArticleMarkdown(d)).toBe('栏目\n\n# 题名\n\n作者\n\n**内容**\n\n落款')
  })
})
