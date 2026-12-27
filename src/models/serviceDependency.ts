/**
 * Directed functional dependency between two services.
 *
 * Direction: sourceServiceId depends on requiredServiceId.
 */
export interface ServiceDependency {
  readonly id: string
  readonly sourceServiceId: string
  readonly requiredServiceId: string
  readonly isEnabled: boolean
  readonly isMandatory: boolean
}