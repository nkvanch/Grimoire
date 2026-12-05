// ============================================================================
// FILE: src/components/live/RequestCard.tsx
// One DM change request with Accept / Modify / Reject, shared by the Table screen (app/live/player.tsx) and the
// pop-up over the player's own sheet (LiveSheetBar), so the two cannot drift apart. Nothing changes until the
// player answers.
// ============================================================================
import { useState } from 'react';
import { describeChanges } from '../../session/roles';
import { parseSignedInt } from '../../session/prepEdit';
import { ChangeRequest, CharacterChange } from '../../session/types';
import { Card, Btn, Field, Row, Muted, Body } from './LiveUi';

export type RequestAnswer = { modified?: CharacterChange[]; acknowledgeStale?: boolean };

// temp_hp carries `amount` (never negative, 5e doesn't stack it); the numeric kinds carry `delta`;
// condition/concentration/stabilize carry neither — they're not editable here, just accepted or
// rejected as the DM proposed them (see isNumericChange below).
type NumericChange = Extract<CharacterChange, { kind: 'exhaustion' | 'max_hp' | 'ability' | 'hp' | 'temp_hp' }>;
function isNumericChange(c: CharacterChange): c is NumericChange {
  return c.kind === 'exhaustion' || c.kind === 'max_hp' || c.kind === 'ability' || c.kind === 'hp' || c.kind === 'temp_hp';
}
function amountOf(c: CharacterChange): number {
  return isNumericChange(c) ? (c.kind === 'temp_hp' ? c.amount : c.delta) : 0;
}
function withAmount(c: CharacterChange, n: number): CharacterChange {
  if (!isNumericChange(c)) return c;
  return c.kind === 'temp_hp' ? { ...c, amount: n } : { ...c, delta: n };
}

/** The amount field's label: the change worded at 0. HP is worded by its sign ("3 damage" / "Heal 3"), so it gets its own. */
function amountLabel(c: NumericChange): string {
  return c.kind === 'hp' ? 'HP change (minus is damage)' : describeChanges([withAmount(c, 0)]).replace(/ [+-]?0$/, '');
}

/** Re-uses the DM's change kinds but lets the player edit each amount. */
function ModifyEditor({
  request,
  onSubmit,
  onCancel,
}: {
  request: ChangeRequest;
  onSubmit: (changes: CharacterChange[]) => void;
  onCancel: () => void;
}) {
  const [amounts, setAmounts] = useState<string[]>(request.original.map(c => String(amountOf(c))));
  const parsed = amounts.map(parseSignedInt);
  const valid = parsed.every((n, i) => {
    const c = request.original[i];
    if (!isNumericChange(c)) return true;
    return n !== null && (c.kind === 'temp_hp' ? n >= 0 : n !== 0);
  });
  return (
    <Card testID="player-modify-editor">
      <Muted>Change the amounts, then accept your version. The DM sees both.</Muted>
      {request.original.map((c, i) =>
        isNumericChange(c) ? (
          <Field
            key={i}
            label={amountLabel(c)}
            value={amounts[i]}
            onChangeText={t => setAmounts(a => a.map((x, j) => (j === i ? t : x)))}
            keyboardType="numbers-and-punctuation"
            testID={`player-modify-amount-${i}`}
          />
        ) : (
          <Body key={i}>{describeChanges([c])}</Body>
        ),
      )}
      <Row>
        <Btn
          small
          label="Accept my version"
          disabled={!valid}
          testID="player-modify-submit"
          onPress={() => onSubmit(request.original.map((c, i) => withAmount(c, parsed[i] as number)))}
        />
        <Btn small kind="ghost" label="Cancel" onPress={onCancel} />
      </Row>
    </Card>
  );
}

export function RequestCard({
  request,
  offline,
  onRespond,
}: {
  request: ChangeRequest;
  offline: boolean;
  onRespond: (decision: 'accept' | 'modify' | 'reject', answer: RequestAnswer) => void;
}) {
  const [modifying, setModifying] = useState(false);
  const r = request;
  const stale = r.staleAgainst !== null;
  const ack: RequestAnswer = stale ? { acknowledgeStale: true } : {};
  return (
    <Card tone={stale ? 'warn' : 'default'} testID={`player-request-${r.label}`}>
      <Body bold>{r.label}</Body>
      <Body>{describeChanges(r.original)}</Body>
      {stale && <Muted>Your character changed since the DM sent this. You can still accept it.</Muted>}
      {modifying ? (
        <ModifyEditor
          request={r}
          onCancel={() => setModifying(false)}
          onSubmit={changes => {
            onRespond('modify', { modified: changes, ...ack });
            setModifying(false);
          }}
        />
      ) : (
        <Row wrap>
          <Btn
            small
            label={stale ? 'Accept anyway' : 'Accept'}
            disabled={offline}
            testID={`player-accept-${r.label}`}
            onPress={() => onRespond('accept', ack)}
          />
          <Btn
            small
            kind="ghost"
            label="Modify"
            disabled={offline}
            onPress={() => setModifying(true)}
            testID={`player-modify-${r.label}`}
          />
          <Btn
            small
            kind="danger"
            label="Reject"
            disabled={offline}
            onPress={() => onRespond('reject', {})}
            testID={`player-reject-${r.label}`}
          />
        </Row>
      )}
    </Card>
  );
}
