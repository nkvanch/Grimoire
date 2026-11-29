// Tapping AC or Speed in the sheet header opens the same breakdown as the Combat tab's stat boxes (asked 2026-11-19).
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { SheetHeader } from '../screen/SheetHeader';
import { AuditModal } from '../AuditModal';
import { recomputeDerived } from '../../../engine/pipeline';
import { DEFAULT_RULES, makeEmptyEntity } from '../../../engine/defaults';

it('AC and Speed in the header open their breakdown', () => {
  const e = recomputeDerived(makeEmptyEntity('t'), DEFAULT_RULES);
  const noop = () => {};
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<SheetHeader goBack={noop} identity={e.identity} setRenameOpen={noop} undoStack={[]} id={e.id} undo={noop}
      redoStack={[]} redo={noop} setHeaderMenuOpen={noop} setInfoOpen={noop} entity={e} hpColor="#0f0" headerHpCurrent={1} headerHpMax={1}
      wildShaped={false} derived={e.derived} resources={e.resources} headerMenuOpen={false} setHistoryOpen={noop} setRulesetChangeOpen={noop}
      freeEditAllowed setFreeEditOpen={noop} versions={null} setVersionsOpen={noop} exporting={false} setExportSheetOpen={noop} issues={[]}
      setIssuesOpen={noop} rules={DEFAULT_RULES} isDm={false} campaignId="" deviceId="" onEntityUpdate={noop} />);
  });
  const stat = () => r.root.findByType(AuditModal).props.stat;
  const press = (label: RegExp) => { act(() => { r.root.find(n => typeof n.props.onPress === 'function' && label.test(n.props.accessibilityLabel ?? '')).props.onPress(); }); };
  expect(stat()).toBeNull();
  press(/^AC /);
  expect(stat()).toBe('ac');
  act(() => { r.root.findByType(AuditModal).props.onClose(); });
  press(/^Speed /);
  expect(stat()).toBe('speed');
});

it('HP opens the max HP breakdown', () => {
  const e = recomputeDerived(makeEmptyEntity('t'), DEFAULT_RULES);
  const noop = () => {};
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<SheetHeader goBack={noop} identity={e.identity} setRenameOpen={noop} undoStack={[]} id={e.id} undo={noop}
      redoStack={[]} redo={noop} setHeaderMenuOpen={noop} setInfoOpen={noop} entity={e} hpColor="#0f0" headerHpCurrent={1} headerHpMax={1}
      wildShaped={false} derived={e.derived} resources={e.resources} headerMenuOpen={false} setHistoryOpen={noop} setRulesetChangeOpen={noop}
      freeEditAllowed setFreeEditOpen={noop} versions={null} setVersionsOpen={noop} exporting={false} setExportSheetOpen={noop} issues={[]}
      setIssuesOpen={noop} rules={DEFAULT_RULES} isDm campaignId="" deviceId="" onEntityUpdate={noop} />);
  });
  act(() => { r.root.find(n => typeof n.props.onPress === 'function' && /^HP /.test(n.props.accessibilityLabel ?? '')).props.onPress(); });
  const modal = r.root.findByType(AuditModal);
  expect(modal.props.stat).toBe('maxHp');
  expect(modal.props.isDm).toBe(false);   // no DM override offered: it would not reach the stored maximum
});
