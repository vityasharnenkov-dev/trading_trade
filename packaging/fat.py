# Склеює збірки для Apple silicon та Intel в один файл (Mach-O universal)
import struct,sys
out,arm,x86=sys.argv[1:]; L=[(0x0100000C,0,open(arm,'rb').read()),(0x01000007,3,open(x86,'rb').read())]
head=struct.pack('>II',0xCAFEBABE,2);body=b'';off=1<<14
for cpu,sub,b in L:
    head+=struct.pack('>IIIII',cpu,sub,off+len(body),len(b),14); body+=b+b'\0'*(-len(b)%(1<<14))
open(out,'wb').write(head+b'\0'*(off-len(head))+body)
