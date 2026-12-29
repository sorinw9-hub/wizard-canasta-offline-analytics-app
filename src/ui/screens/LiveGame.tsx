import { useStore } from '../../store/store';
import { Content, Page } from '../components/layout';
import { Button, Empty } from '../components/ui';
import { navigate } from '../nav';
import { CanastaLive } from './CanastaLive';
import { WizardLive } from './WizardLive';

export function LiveGame({ id }: { id: string }) {
  const game = useStore((s) => s.games.find((g) => g.id === id));
  if (!game)
    return (
      <Page title="Partie nicht gefunden" back={() => navigate({ name: 'home' })}>
        <Content>
          <Empty title="Diese Partie existiert nicht mehr" action={<Button onClick={() => navigate({ name: 'home' })}>Zur Übersicht</Button>} />
        </Content>
      </Page>
    );
  return game.type === 'wizard' ? <WizardLive game={game} /> : <CanastaLive game={game} />;
}
