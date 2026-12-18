type Tool = 'move' | 'rotate'

type EditorToolbarProps = {
  tool: Tool
  onAddBox: () => void
  onSetTool: (tool: Tool) => void
}

function EditorToolbar({ tool, onAddBox, onSetTool }: EditorToolbarProps) {
  return (
    <div className="editor-toolbar">
      <button onClick={onAddBox}>Add Box (⇧A)</button>
      <button className={tool === 'move' ? 'active' : ''} onClick={() => onSetTool('move')}>
        Move (G)
      </button>
      <button className={tool === 'rotate' ? 'active' : ''} onClick={() => onSetTool('rotate')}>
        Rotate (R)
      </button>
    </div>
  )
}

export default EditorToolbar
