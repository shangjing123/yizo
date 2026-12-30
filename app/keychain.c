/* Yizo's only Keychain record. Input comes from a private stdin pipe. */
#include <Security/Security.h>
#include <stdio.h>
#include <string.h>
int main(int argc, char **argv) {
  if(argc!=2)return 1;
  const char service[]="com.yizo.studio.aihubmax", account[]="shared-key";
  const int read=!strcmp(argv[1],"read"),save=!strcmp(argv[1],"save"),forget=!strcmp(argv[1],"forget");
  if(!read&&!save&&!forget)return 1;
  UInt32 n=0; void *data=NULL; SecKeychainItemRef item=NULL;
  OSStatus err=SecKeychainFindGenericPassword(NULL,strlen(service),service,strlen(account),account,
      read?&n:NULL,read?&data:NULL,&item);
  if(read && err==errSecSuccess){
    fwrite(data,1,n,stdout);
    SecKeychainItemFreeContent(NULL,data);
  } else if(save && (err==errSecItemNotFound||err==errSecSuccess)){
    char bytes[4097]; size_t k=fread(bytes,1,sizeof bytes,stdin);
    if(k<1||k>4096)return 1;
    err=item?SecKeychainItemModifyAttributesAndData(item,NULL,k,bytes):
       SecKeychainAddGenericPassword(NULL,strlen(service),service,strlen(account),account,k,bytes,NULL);
    memset_s(bytes,sizeof bytes,0,sizeof bytes);
  } else if(forget){
    if(item)err=SecKeychainItemDelete(item);
    else if(err==errSecItemNotFound)err=errSecSuccess;
  }
  if(item)CFRelease(item);
  return err==errSecSuccess?0:(err==errSecItemNotFound?2:1);
}
