import { Composition } from 'remotion'
import { AbreACortina } from './AbreACortina'
import { TeatroD01V1 } from './TeatroD01V1'

export const Root = () => (
  <>
  <Composition
    id="AbreACortina"
    component={AbreACortina}
    durationInFrames={900}
    fps={30}
    width={1080}
    height={1920}
  />
  <Composition id="TeatroD01V1" component={TeatroD01V1} durationInFrames={900} fps={30} width={1080} height={1920} />
  </>
)
