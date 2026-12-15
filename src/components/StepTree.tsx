import type { NowTreeNode } from '../now.ts'

export function StepTree({ node }: { node: NowTreeNode }) {
  return (
    <ul className="step-tree min-w-0">
      <TreeNode node={node} />
    </ul>
  )
}

function TreeNode({ node }: { node: NowTreeNode }) {
  const tone = node.current
    ? 'text-[1.15rem] leading-snug font-medium tracking-[-0.03em] text-white'
    : node.kind === 'goal'
      ? 'text-[12px] leading-snug text-[#8a8a8a]'
      : 'text-[13px] leading-snug text-[#b5b5b5]'
  return (
    <li className={tone} data-current={node.current ? 'true' : undefined}>
      <span className="text-balance">{node.title}</span>
      {node.children.length > 0 ? (
        <ul>
          {node.children.map((child) => (
            <TreeNode key={child.id} node={child} />
          ))}
        </ul>
      ) : null}
    </li>
  )
}
