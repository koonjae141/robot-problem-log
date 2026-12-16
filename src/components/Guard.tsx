import { Component, type ReactNode } from 'react'

/** Shows a recover screen instead of a blank page if a page crashes. */
export class Guard extends Component<{ children: ReactNode; resetKey: string }, { err: Error | null; key: string }> {
  state = { err: null as Error | null, key: this.props.resetKey }
  static getDerivedStateFromError(err: Error) {
    return { err }
  }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { err: Error | null; key: string }) {
    return p.resetKey !== s.key ? { err: null, key: p.resetKey } : null
  }
  componentDidCatch(err: Error) {
    console.error('page crash', err)
  }
  render() {
    if (!this.state.err) return this.props.children
    return (
      <div className="crash card glass" role="alert">
        <h2>หน้านี้แสดงผลไม่ได้</h2>
        <div className="sub">ข้อมูลยังอยู่ครบ ลองกดโหลดใหม่ ถ้ายังเป็นอีก แคปหน้าจอนี้ส่งมาได้เลย</div>
        <pre>{String(this.state.err.message || this.state.err)}</pre>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => location.reload()}>โหลดใหม่</button>
          <a className="btn" href="#/">กลับหน้าภาพรวม</a>
        </div>
      </div>
    )
  }
}
