import { Composition } from 'remotion'
import { AbreACortina } from './AbreACortina'
import { TeatroD01V1 } from './TeatroD01V1'
import { TeatroD01V2 } from './TeatroD01V2'
import { TeatroD01V3 } from './TeatroD01V3'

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
  <Composition id="TeatroD01V2" component={TeatroD01V2} durationInFrames={1350} fps={30} width={1080} height={1920} />
  <Composition id="TeatroD01V3" component={TeatroD01V3} durationInFrames={990} fps={30} width={1080} height={1920} />
  </>
)
