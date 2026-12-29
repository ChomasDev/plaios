export class LocalHelper {
  require(value: string) {
    return value.trim();
  }
}

export const normalized = new LocalHelper().require("text");
