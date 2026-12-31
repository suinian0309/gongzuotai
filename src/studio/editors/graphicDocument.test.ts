import {describe,it,expect} from 'vitest'
import {allowedGraphicImage,normalizeGraphicDocument,makeGraphicPage,reorderGraphicPages,duplicateGraphicPage,graphicPageMarkup,exportGraphicHtml,graphicFilename,graphicPageLimit} from './graphicDocument'

describe('local multi-page graphic editor document',()=>{
  it('creates one cover and preserves edits on JSON roundtrip',()=>{
    const d=normalizeGraphicDocument(undefined);expect(d.pages).toHaveLength(1)
    d.pages[0]!.title='第一章';d.pages[0]!.body='两行\n正文';d.ratio='1:1'
    expect(normalizeGraphicDocument(JSON.parse(JSON.stringify(d)))).toEqual(d)
  })
  it('reorders or duplicates without losing original page data',()=>{
    const a=makeGraphicPage('cover'),b=makeGraphicPage('feature'),c=makeGraphicPage('end')
    expect(reorderGraphicPages([a,b,c],b.id,-1)).toEqual([b,a,c])
    expect(reorderGraphicPages([a,b,c],a.id,-1)).toEqual([a,b,c])
    const copy=duplicateGraphicPage([a,b,c],a.id)
    expect(copy).toHaveLength(4);expect(copy[1]?.id).not.toBe(a.id);expect(copy[1]?.title).toBe(a.title)
    expect(copy.slice(2)).toEqual([b,c])
  })
  it('bounds imported page count and normalizes malformed and duplicate records',()=>{
    const pages=Array.from({length:50},()=>({id:'duplicate',layout:'bogus',foreground:'url(bad)',image:'https://example.com/file',title:'x'.repeat(300)}))
    const d=normalizeGraphicDocument({pages,ratio:'100:1'})
    expect(d.pages).toHaveLength(graphicPageLimit);expect(new Set(d.pages.map(p=>p.id)).size).toBe(graphicPageLimit)
    expect(d.ratio).toBe('4:5');expect(d.pages[0]).toMatchObject({layout:'feature',foreground:'#272520',image:'',title:'x'.repeat(100)})
  })
  it('exports actual renderable offline HTML in current page order with safe text and local image',()=>{
    const d=normalizeGraphicDocument(undefined);d.title='系列<script>alert("x")</script>'
    const a=makeGraphicPage('feature'),b=makeGraphicPage('quote');a.title='A</h1><script>bad</script>';a.body='第一段\n第二段';b.title='B结束';b.image='data:image/png;base64,AA=='
    d.pages=[b,a]
    const html=exportGraphicHtml(d)
    expect(html).toContain('<!DOCTYPE html>');expect(html).toContain('B结束');expect(html.indexOf('B结束')).toBeLessThan(html.indexOf('第一段'))
    expect(html).toContain('第一段\n第二段');expect(html).toContain('data:image/png;base64,AA==');expect(html).toContain('02 / 02')
    expect(html).not.toContain('<script>');expect(graphicPageMarkup(a,0,2)).toContain('&lt;/h1&gt;&lt;script&gt;')
  })
  it('rejects remote and SVG image data, and strips unsafe filename characters',()=>{
    expect(allowedGraphicImage('https://bad.example/a.png')).toBe(false)
    expect(allowedGraphicImage('data:image/svg+xml;base64,AAA=')).toBe(false)
    expect(allowedGraphicImage('data:image/jpeg;base64,AAAA')).toBe(true)
    expect(graphicFilename(' ../a:b? ','html')).toBe('.._a_b_.html')
  })
})
