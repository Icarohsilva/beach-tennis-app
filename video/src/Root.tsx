import { Composition } from 'remotion'
import { AbreACortina } from './AbreACortina'

export const Root = () => (
  <Composition
    id="AbreACortina"
    component={AbreACortina}
    durationInFrames={900}
    fps={30}
    width={1080}
    height={1920}
  />
)
